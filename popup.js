const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; n.textContent = text; return n; };
const show = (...nodes) => $('out').replaceChildren(...nodes.filter(Boolean));

const fmtDay = (e) => new Date(e.time).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
const fmtFull = (e) => e.dateOnly ? fmtDay(e) : `${fmtDay(e)}, ${new Date(e.time).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
function ago(time) {
  const day = (t) => { const d = new Date(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5; };
  const n = Math.max(0, day(Date.now()) - day(time));
  return n === 0 ? 'Today' : n === 1 ? 'Yesterday' : n < 60 ? `${n} days ago` : `${n} days ago (about ${Math.round(n / 30.4)} months)`;
}
const KIND = { posted: 'Posted', created: 'Created', updated: 'Last edited' };

// Runs inside the page
async function collect() {
  let freshHtml = '';
  try {
    const r = await fetch(location.href, { credentials: 'same-origin', signal: AbortSignal.timeout(8000) });
    if (r.ok) freshHtml = await r.text();
  } catch { /* the live copy is still available */ }
  return {
    url: location.href,
    html: document.documentElement.outerHTML,
    freshHtml,
    titles: [...document.querySelectorAll('h1, h2')].slice(0, 12).map((h) => h.textContent.trim())
      .concat(document.querySelector('meta[property="og:title"]')?.content || ''),
    links: [...document.querySelectorAll('iframe[src]')].map((f) => f.src)
      .concat(performance.getEntriesByType('resource').map((e) => e.name)),
  };
}
async function pageJson(path) {
  try {
    const r = await fetch(path, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}
async function api(url) {
  try {
    const r = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(8000) });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

function render(r) {
  const job = r.title ? el('p', 'job', r.title) : null;
  if (!r.best) {
    show(job, el('h1', '', r.listing ? 'Open one job first' : 'No posting date found'),
      el('p', 'ago', r.listing ? 'This page lists several jobs. Open the one you want, then click again.'
        : 'This site does not send a posting date for this page.'));
  } else {
    show(job, el('p', 'label', KIND[r.best.kind]), el('h1', '', fmtDay(r.best)), el('p', 'ago', ago(r.best.time)),
      el('p', 'quiet', `Source: ${r.best.source}`), ...r.notes.map((n) => el('p', 'note', n)));
  }
  if (r.others.length) {
    const dl = document.createElement('dl');
    for (const e of r.others) {
      const row = document.createElement('div');
      row.append(el('dt', '', `${KIND[e.kind]} · ${e.source}`), el('dd', '', fmtFull(e)));
      dl.append(row);
    }
    $('out').append(dl);
  }
}

async function checkArchive(url) {
  const out = $('archiveOut');
  // Ask first: this sends the job's address to archive.org
  if (!(await chrome.permissions.request({ origins: ['https://web.archive.org/*'] }))) return;
  $('archive').disabled = true;
  out.hidden = false;
  out.textContent = 'Checking…';
  try {
    const q = `https://web.archive.org/cdx/search/cdx?output=json&fl=timestamp&filter=statuscode:200&limit=1&url=${encodeURIComponent(url)}`;
    const r = await fetch(q, { signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(r.status);
    const ts = ((await r.json())[1] || [])[0];
    out.textContent = ts
      ? `First archived ${fmtDay({ time: Date.UTC(+ts.slice(0, 4), ts.slice(4, 6) - 1, +ts.slice(6, 8), 12) })}. The page existed by then, so the job is at least that old.`
      : 'The web archive has no copy of this page.';
  } catch {
    out.textContent = 'The web archive did not answer. Try again later.';
    $('archive').disabled = false;
  }
}

$('matches').addEventListener('click', () => chrome.tabs.create({ url: 'jobs.html' }));
// Drafts an application on the page that is open now, for jobs found elsewhere
let jobTitle = '';
async function offerFill(tabId, page) {
  const { resumes = [], activeResume, apps = {} } = await chrome.storage.local.get(['resumes', 'activeResume', 'apps']);
  $('fillHere').hidden = false;
  if (!resumes.length) {
    $('fillHere').lastChild.textContent = 'Add your resume to fill this';
    $('fillHere').addEventListener('click', () => chrome.tabs.create({ url: 'jobs.html#me' }));
    return;
  }
  $('fillHere').addEventListener('click', async () => {
    const mine = Object.values(apps).find((a) => a.tabId === tabId), id = mine ? mine.id : JobMatch.key(page);
    if (!apps[id]) apps[id] = { id, title: jobTitle || page.titles.find(Boolean) || 'Job', company: new URL(page.url).hostname.replace(/^www\./, ''), url: page.url, applyUrl: page.url, resumeId: activeResume, letter: '', created: Date.now() };
    Object.assign(apps[id], { tabId, status: 'review' });
    await chrome.storage.local.set({ apps });
    chrome.runtime.sendMessage({ type: 'fillHere', appId: id, tabId });
    window.close();
  });
}

(async () => {
  try {
    const forced = Number(new URLSearchParams(location.search).get('tab'));
    const tabId = forced || (await chrome.tabs.query({ active: true, currentWindow: true }))[0].id;
    const run = async (func, args = []) => (await chrome.scripting.executeScript({ target: { tabId }, func, args }))[0].result;
    const page = await run(collect);
    await offerFill(tabId, page); // before the date check, which can take a few seconds
    const found = await JobDate.find(page, api, (path) => run(pageJson, [path]));
    jobTitle = found.title || '';
    render(found);
    $('archive').hidden = false;
    $('archive').addEventListener('click', () => checkArchive(page.url));
  } catch {
    show(el('h1', '', 'Can\u2019t read this page'), el('p', 'ago', 'Open a job on a company career site, then click the icon again.'));
  }
})();
