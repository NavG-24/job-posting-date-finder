// Opens application pages, keeps the queue up to date, and submits only when the person presses Approve in the bar.
// Web pages' side of the extension can't read saved details; it gets only what one draft needs
chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });

// Details may be filled in only on the employer's own site and on the hiring systems that host employers' forms.
// A draft tab that wanders elsewhere, and any other frame on the page (ads, trackers), gets nothing.
const HOSTS = ['greenhouse.io', 'lever.co', 'ashbyhq.com', 'myworkdayjobs.com', 'myworkdaysite.com', 'oraclecloud.com', 'smartrecruiters.com', 'eightfold.ai'];
const hostOf = (u) => { try { const x = new URL(u); return x.protocol === 'https:' ? x.host : ''; } catch { return ''; } };
const allowed = (app) => ({ exact: [...new Set([app.url, app.applyUrl, app.okUrl].map(hostOf).filter(Boolean))], under: HOSTS });
const mayFill = (host, a) => a.exact.includes(host) || a.under.some((h) => host.endsWith(`.${h}`));
const load = async (k, d) => (await chrome.storage.local.get(k))[k] ?? d;
let chain = Promise.resolve(); // one write at a time, so drafts opened together don't overwrite each other
const locked = (fn) => (chain = chain.then(fn, fn));
const patch = (id, p) => locked(async () => {
  const apps = await load('apps', {});
  if (!apps[id]) return null;
  Object.assign(apps[id], p);
  await chrome.storage.local.set({ apps });
  return apps[id];
});
const inject = async (tabId, allFrames, func, args = []) =>
  (await chrome.scripting.executeScript({ target: { tabId, allFrames }, func, args })).map((r) => ({ frameId: r.frameId, ...(r.result && typeof r.result === 'object' ? r.result : { value: r.result }) }));
const ready = (tabId) => chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ['apply.js', 'workday.js'] });
const combine = (rs) => ({ filled: rs.reduce((n, r) => n + (r.filled || 0), 0), fields: rs.reduce((n, r) => n + (r.fields || 0), 0), missing: rs.flatMap((r) => r.missing || []), canSubmit: rs.some((r) => r.canSubmit), done: rs.some((r) => r.done) });
const bar = async (tabId, s) => inject(tabId, false, (x) => globalThis.JobApply.showBar(x), [{ ...s, at: await load('barAt', null) }]);

// The employer's own posting date, read from the page that is already open
async function postedOn(tabId) {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['finder.js'] });
    const [r] = await inject(tabId, false, async () => {
      const page = { url: location.href, html: document.documentElement.outerHTML, freshHtml: '', titles: [...document.querySelectorAll('h1, h2')].slice(0, 12).map((h) => h.textContent.trim()), links: [] };
      const get = async (p) => { try { const r = await fetch(p, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(6000) }); return r.ok ? await r.json() : null; } catch { return null; } };
      const f = await globalThis.JobDate.find(page, async () => null, get);
      return f.best ? { kind: f.best.kind, time: f.best.time } : {};
    });
    return r.time ? { kind: r.kind, time: r.time } : null;
  } catch { return null; }
}

// A private GPA stays here: the page never receives it, and no saved answer about it is reused
function forPage(me, answers) {
  if (me.gpaPrivate === false) return { me, answers };
  const { gpa, ...rest } = me;
  return { me: { ...rest, education: (me.education || []).map(({ gpa: _, ...e }) => e) }, answers: Object.fromEntries(Object.entries(answers).filter(([k]) => !/\bg\.?p\.?a\b|grade point/i.test(k))) };
}
const busy = new Set(), again = new Set();
async function draft(id, asked) {
  const apps = await load('apps', {}), app = apps[id];
  if (!app || !app.tabId) return;
  if (busy.has(id)) return void again.add(id); // the page moved on while it was being filled
  busy.add(id);
  try {
    const { me = {}, resumes = [], answers = {}, activeResume } = await chrome.storage.local.get(['me', 'resumes', 'answers', 'activeResume']);
    const resume = resumes.find((r) => r.id === app.resumeId) || resumes.find((r) => r.id === activeResume);
    await ready(app.tabId);
    const [{ value: here }] = await inject(app.tabId, false, () => location.href);
    if (asked && hostOf(here)) { app.okUrl = here; await patch(id, { okUrl: here }); } // the person chose to fill this site
    if (!mayFill(hostOf(here), allowed(app))) {
      await patch(id, { status: 'review', fields: 0, missing: [], canSubmit: false, error: 'This draft’s tab is on a different site now. Check it is the right one, then press Fill this page.' });
      return await bar(app.tabId, { appId: id, fields: 0, missing: [], warning: 'This is a different site from the job page, so nothing was filled in. Press Fill this page only if it is the right one.' });
    }
    await new Promise((r) => setTimeout(r, 1200)); // most forms are drawn after the page loads
    if (/\.myworkday(?:jobs|site)\.com$/.test(hostOf(here))) await bar(app.tabId, { appId: id, state: 'filling' });
    const date = app.date || await postedOn(app.tabId);
    const sum = combine(await inject(app.tabId, true, (x) => globalThis.JobApply.fill(x), [{ allow: allowed(app), ...forPage(me, answers), letter: app.letter, resume: resume && { name: resume.name, type: resume.type, data: resume.data } }]));
    const old = date && me.maxDays && Date.now() - date.time > (me.maxDays + 1) * 864e5;
    const warning = old ? `The site says this job was ${date.kind} on ${new Date(date.time).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}, older than your ${me.maxDays}-day limit.` : '';
    await patch(id, { status: 'review', filled: Math.max(app.filled || 0, sum.filled), fields: sum.fields, missing: sum.missing, canSubmit: sum.canSubmit, date: date || null, warning, error: '' });
    await bar(app.tabId, { appId: id, ...sum, warning });
  } catch (e) {
    await patch(id, { status: 'review', fields: 0, missing: [], canSubmit: false, error: /cannot access|permission/i.test(e.message) ? 'The site moved to another address. Open it, then click the extension’s icon and choose Fill this application.' : 'Couldn’t fill this page. Open it and try Fill this page.' });
  } finally { busy.delete(id); if (again.delete(id)) draft(id); }
}

async function approve(id) {
  const app = (await load('apps', {}))[id];
  if (!app) return;
  await ready(app.tabId);
  const frames = await inject(app.tabId, true, (a) => globalThis.JobApply.check(a), [allowed(app)]), sum = combine(frames);
  // Required answers still empty: show them again instead of sending
  if (sum.missing.length || !sum.canSubmit) {
    await patch(id, { missing: sum.missing, canSubmit: sum.canSubmit });
    return bar(app.tabId, { appId: id, ...sum, warning: app.warning });
  }
  const { me = {} } = await chrome.storage.local.get('me');
  const learned = Object.assign({}, ...(await inject(app.tabId, true, (m) => ({ got: globalThis.JobApply.learn(m) }), [forPage(me, {}).me])).map((r) => r.got || {}));
  await locked(async () => chrome.storage.local.set({ answers: { ...(await load('answers', {})), ...learned } }));
  await patch(id, { status: 'sent', approvedAt: Date.now(), missing: [] });
  const target = frames.find((f) => f.canSubmit).frameId;
  await chrome.scripting.executeScript({ target: { tabId: app.tabId, frameIds: [target] }, func: () => globalThis.JobApply.submit() });
  for (let i = 0; i < 10; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    if (await confirm(id)) return;
  }
  await bar(app.tabId, { appId: id, state: 'sent' }).catch(() => {});
}
async function confirm(id) {
  const app = (await load('apps', {}))[id];
  if (!app) return false;
  if (app.status === 'submitted') return true;
  try {
    await ready(app.tabId);
    if (!combine(await inject(app.tabId, true, () => globalThis.JobApply.check())).done) return false;
    await patch(id, { status: 'submitted', submittedAt: Date.now() });
    await bar(app.tabId, { appId: id, state: 'submitted' });
    return true;
  } catch { return false; }
}

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  (async () => {
    const apps = await load('apps', {}), app = apps[m.appId], fromTab = sender.tab && app && sender.tab.id === app.tabId, fromUs = (sender.url || '').startsWith(chrome.runtime.getURL(''));
    if (fromUs && m.type === 'open') {
      let tab = app.tabId && await chrome.tabs.get(app.tabId).catch(() => null);
      if (!tab) { tab = await chrome.tabs.create({ url: app.applyUrl, active: !!m.active }); await patch(m.appId, { tabId: tab.id, status: 'opening', filled: 0 }); }
      else if (m.active) { await chrome.tabs.update(tab.id, { active: true }); await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {}); }
    } else if (fromUs && m.type === 'fillHere') {
      await patch(m.appId, { tabId: m.tabId });
      await draft(m.appId, true);
    } else if (fromTab) {
      if (m.type === 'refill') { await patch(m.appId, { status: 'review' }); await draft(m.appId, true); }
      if (m.type === 'barAt' && Number.isFinite(m.x) && Number.isFinite(m.y)) await chrome.storage.local.set({ barAt: { x: m.x, y: m.y } });
      if (m.type === 'step' && /^(?:opening|review)$/.test(app.status)) await draft(m.appId);
      if (m.type === 'approve') await approve(m.appId);
      if (m.type === 'markSubmitted') { await patch(m.appId, { status: 'submitted', submittedAt: Date.now() }); await bar(app.tabId, { appId: m.appId, state: 'submitted' }); }
      if (m.type === 'jump') for (const f of await inject(app.tabId, true, (l) => globalThis.JobApply.jump(l), [m.label])) if (f.value) break;
    }
    reply(true);
  })().catch((e) => { console.warn(e); reply(false); });
  return true;
});

chrome.tabs.onUpdated.addListener(async (tabId, info) => {
  if (info.status !== 'complete') return;
  const app = Object.values(await load('apps', {})).find((a) => a.tabId === tabId);
  if (!app) return;
  if (app.status === 'sent') { if (!(await confirm(app.id))) await bar(tabId, { appId: app.id, state: 'sent' }).catch(() => {}); }
  else if (app.status === 'opening' || app.status === 'review') await draft(app.id);
});
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const app = Object.values(await load('apps', {})).find((a) => a.tabId === tabId);
  if (app) await patch(app.id, { tabId: null, ...(app.status === 'review' || app.status === 'opening' ? { status: 'draft' } : {}) });
});
// Tab numbers don't survive a browser restart
chrome.runtime.onStartup.addListener(() => locked(async () => {
  const apps = await load('apps', {});
  for (const a of Object.values(apps)) { a.tabId = null; if (a.status === 'review' || a.status === 'opening') a.status = 'draft'; }
  await chrome.storage.local.set({ apps });
}));
