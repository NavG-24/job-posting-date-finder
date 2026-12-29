const $ = (id) => document.getElementById(id), M = globalThis.JobMatch;
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.flat().filter((k) => k != null && k !== false && k !== '')); return n; };
const store = chrome.storage.local;
const day = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: new Date(t).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
const ago = (t) => { const n = Math.max(0, Math.floor((Date.now() - t) / 864e5)); return n === 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`; };
const LISTS = { newGrad: 'https://raw.githubusercontent.com/SimplifyJobs/New-Grad-Positions/dev/.github/scripts/listings.json', interns: 'https://raw.githubusercontent.com/SimplifyJobs/Summer2027-Internships/dev/.github/scripts/listings.json' };
const DEFAULTS = { fields: ['software', 'embedded', 'hardware', 'ml'], maxDays: 7, maxYears: 2, usOnly: true, noRemote: true, newGrad: true, interns: false, places: '', keywords: '', companies: '' };

let S = {}, raw = [], ranked = [], shown = 30, problems = [];
const picked = new Set();
const resumeNow = () => S.resumes.find((r) => r.id === S.activeResume);
const list = (s) => String(s || '').split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
function profile() {
  const skills = M.skillsIn((resumeNow() || {}).text || '');
  return { ...S.me, ...S.prefs, places: list(S.prefs.places), keywords: list(S.prefs.keywords), skills, strength: M.fieldStrength(skills) };
}

// ---- Matches ----
const getJson = async (url) => { const r = await fetch(url, { credentials: 'omit', cache: 'no-cache', signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new Error(r.status); return r.json(); };
async function search() {
  if (!resumeNow()) return go('me');
  $('search').disabled = true; $('summary').textContent = 'Looking for jobs…';
  problems = []; raw = []; picked.clear();
  await Promise.all([
    ...Object.keys(LISTS).filter((k) => S.prefs[k]).map(async (k) => { try { raw.push(...M.fromList(await getJson(LISTS[k]))); } catch { problems.push(k === 'interns' ? 'the internship list' : 'the new-grad list'); } }),
    ...String(S.prefs.companies || '').split('\n').map((l) => l.trim()).filter(Boolean).map(async (l) => {
      const b = M.boardFrom(l);
      try { if (!b) throw 0; raw.push(...M.fromBoard(b, await getJson(M.boardUrl(b)))); } catch { problems.push(l); }
    }),
  ]);
  raw = raw.filter((j) => /^https:\/\//.test(j.url || ''));
  shown = 30; rerank();
  // Read the full text of the best matches where the hiring system publishes it, then sort again
  const todo = ranked.slice(0, 80).filter((j) => !j.description);
  const byKey = new Map(raw.map((j) => [M.key(j), j]));
  await Promise.all([0, 1, 2, 3].map(async () => { for (let j; (j = todo.shift());) { const d = await details(j.url); if (d) Object.assign(byKey.get(j.id) || {}, d); } }));
  rerank();
  await store.set({ lastSearch: { at: Date.now(), raw: ranked.slice(0, 400).map(({ match, ...j }) => ({ ...j, description: (j.description || '').slice(0, 12000) })) } });
  $('search').disabled = false;
}
async function details(url) {
  const [t] = JobDate.detect(url, '', []);
  try {
    if (t && t.ats === 'greenhouse' && t.boards[0]) { const j = await getJson(`https://boards-api.greenhouse.io/v1/boards/${t.boards[0]}/jobs/${t.id}`); return { description: M.plain(j.content), posted: Date.parse(j.first_published) || 0 }; }
    if (t && t.ats === 'lever') { const j = await getJson(`https://api.${t.eu ? 'eu.' : ''}lever.co/v0/postings/${t.org}/${t.id}`); return { description: M.leverText(j), created: j.createdAt || 0 }; }
    if (t && t.ats === 'ashby') { const j = (await getJson(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(t.orgs[0])}`)).jobs.find((x) => (x.jobUrl || '').includes(t.id)); return j && { description: j.descriptionPlain || M.plain(j.descriptionHtml), posted: Date.parse(j.publishedAt) || 0 }; }
  } catch { /* the listing still stands on its own */ }
  return null;
}
function rerank() {
  ranked = M.rank(raw, profile()).filter((j) => !S.hidden[j.id] && !S.apps[j.id]);
  renderMatches();
}
const fit = (n) => n >= 70 ? 'Strong match' : n >= 50 ? 'Good match' : 'Possible match';
function renderMatches() {
  $('search').textContent = raw.length ? 'Refresh' : 'Find jobs';
  $('summary').textContent = !resumeNow() ? 'Add a resume first, and this page will rank jobs against it.'
    : !raw.length && !problems.length ? 'Press Find jobs to search.'
      : `${ranked.length} ${ranked.length === 1 ? 'job fits' : 'jobs fit'} your resume and limits.${problems.length ? ` Couldn’t load ${problems.join(', ')}.` : ''}`;
  $('list').replaceChildren(...ranked.slice(0, shown).map((j) => {
    const box = el('input', { type: 'checkbox', checked: picked.has(j.id), ariaLabel: `Select ${j.title} at ${j.company}` });
    box.onchange = () => { box.checked ? picked.add(j.id) : picked.delete(j.id); renderBatch(); };
    const when = j.posted ? `Posted ${ago(j.posted)}` : j.created ? `Created ${ago(j.created)}` : j.listed ? `Listed ${ago(j.listed)}` : '';
    const places = j.match.locations, prep = el('button', { className: 'alt', textContent: 'Prepare application' }), hide = el('button', { className: 'plain', textContent: 'Hide' });
    prep.onclick = () => prepare([j]);
    hide.onclick = async () => { S.hidden[j.id] = 1; await store.set({ hidden: S.hidden }); picked.delete(j.id); rerank(); };
    return el('li', {}, box, el('div', {}, el('h3', {}, el('a', { href: j.url, target: '_blank', rel: 'noreferrer', textContent: j.title })),
      el('p', { className: 'meta', textContent: [j.company, places.slice(0, 3).join('; ') + (places.length > 3 ? ` and ${places.length - 3} more` : '')].filter(Boolean).join(' · ') }),
      el('p', { className: 'why', textContent: [...j.match.reasons, j.match.shared.length && `Uses your ${j.match.shared.slice(0, 6).join(', ')}`, j.match.missing.length && `also wants ${j.match.missing.slice(0, 4).join(', ')}`, /citizenship/i.test(j.sponsorship || '') && 'US citizenship required'].filter(Boolean).join(' · ') })),
    el('div', { className: 'side' }, el('p', { className: 'fit', textContent: fit(j.match.score) }), el('p', { className: 'quiet', textContent: when, title: j.listed && !j.posted && !j.created ? 'The day the job list first showed it. The real posting date is checked when you prepare the application.' : '' }), el('div', { className: 'actions' }, prep, hide)));
  }));
  $('more').hidden = ranked.length <= shown;
  renderBatch();
}
function renderBatch() { $('batch').hidden = !picked.size; $('batch').firstElementChild.textContent = `${picked.size} selected`; }

// ---- Applications ----
async function prepare(jobs) {
  // Chrome asks for access to each company's site, and must be asked before anything else happens
  const origins = [...new Set(jobs.map((j) => `${new URL(j.url).origin}/*`))];
  if (!(await chrome.permissions.request({ origins }).catch(() => false))) return;
  const me = profile(), apps = (await store.get('apps')).apps || {};
  me.strongest = me.skills.slice(0, 5);
  for (const j of jobs) apps[j.id] = { id: j.id, title: j.title, company: j.company, url: j.url, applyUrl: M.applyUrl(j.url), locations: j.match.locations, resumeId: S.activeResume, letter: M.letter(j, me), status: 'draft', created: Date.now(), date: j.posted ? { kind: 'posted', time: j.posted } : null };
  await store.set({ apps });
  S.apps = apps; picked.clear(); rerank(); go('apps');
  for (const j of jobs) await chrome.runtime.sendMessage({ type: 'open', appId: j.id });
}
const STATUS = { draft: 'Not filled in yet', opening: 'Filling in the form…', sent: 'Submit pressed, not confirmed by the site' };
function renderApps() {
  const all = Object.values(S.apps).sort((a, b) => b.created - a.created), waiting = all.filter((a) => a.status === 'review');
  $('waiting').hidden = !waiting.length; $('waiting').textContent = waiting.length;
  if ($('queue').contains(document.activeElement) && document.activeElement.tagName === 'TEXTAREA') return; // don't redraw while typing
  const save = async (id, p) => { const apps = (await store.get('apps')).apps || {}; if (p) Object.assign(apps[id], p); else delete apps[id]; await store.set({ apps }); };
  const card = (a) => {
    const open = el('button', { className: a.status === 'submitted' ? 'alt' : 'go', textContent: a.status === 'review' ? 'Review and approve' : a.status === 'submitted' ? 'Open page' : a.status === 'sent' ? 'Check the page' : 'Fill in the form' });
    open.onclick = async () => {
      if (a.status === 'submitted' && !a.tabId) return void window.open(a.url, '_blank', 'noreferrer');
      if (!(await chrome.permissions.request({ origins: [`${new URL(a.applyUrl).origin}/*`] }).catch(() => false))) return;
      chrome.runtime.sendMessage({ type: 'open', appId: a.id, active: true });
    };
    const drop = el('button', { className: 'plain', textContent: a.status === 'submitted' ? 'Remove from list' : 'Discard draft' });
    drop.onclick = () => save(a.id);
    const m = a.missing || [], unsent = a.status !== 'submitted' && a.status !== 'sent';
    const letter = el('textarea', { rows: 10, value: a.letter || '', ariaLabel: `Cover letter for ${a.title}` });
    letter.onchange = () => save(a.id, { letter: letter.value });
    const which = el('select', { ariaLabel: 'Resume to send' }, ...S.resumes.map((r) => el('option', { value: r.id, textContent: r.name, selected: r.id === a.resumeId })));
    which.onchange = () => save(a.id, { resumeId: which.value });
    return el('div', { className: 'card' }, el('h3', { textContent: a.title }), el('p', { className: 'meta', textContent: [a.company, (a.locations || []).slice(0, 2).join('; ')].filter(Boolean).join(' · ') }),
      el('p', { className: 'quiet', textContent: a.status === 'submitted' ? `Submitted ${day(a.submittedAt)}` : a.status === 'review' ? (a.error || (!a.fields ? 'Open it to reach the form. The site may ask you to sign in or press Apply first.' : `${a.filled} ${a.filled === 1 ? 'answer' : 'answers'} filled in${m.length ? `, ${m.length} left for you` : '. Ready for your approval'}`)) : STATUS[a.status] }),
      a.warning && unsent && el('p', { className: 'warn', textContent: a.warning }),
      a.status === 'review' && m.length ? el('ul', { className: 'needs' }, ...m.slice(0, 8).map((t) => el('li', { textContent: t }))) : '',
      unsent && el('details', {}, el('summary', { textContent: 'Resume and cover letter' }), el('p', { className: 'pickResume' }, 'Resume: ', which), letter, el('p', { className: 'quiet', textContent: 'The letter is used only if the form has a box for one. If the form is already open, change it there.' })),
      el('div', { className: 'actions' }, open, drop));
  };
  const group = (title, items) => items.length ? [el('h2', { textContent: title }), ...items.map(card)] : [];
  $('queue').replaceChildren(...(all.length ? [...group('Waiting for you', all.filter((a) => a.status !== 'submitted')), ...group('Submitted', all.filter((a) => a.status === 'submitted'))]
    : [el('p', { className: 'quiet', textContent: 'No applications yet. Prepare one from Matches, or open any job’s application form and click the extension’s icon.' })]));
}

// ---- Resume and details ----
const FORM = [['firstName', 'First name'], ['lastName', 'Last name'], ['email', 'Email'], ['phone', 'Phone'], ['city', 'City and state'], ['linkedin', 'LinkedIn'], ['github', 'GitHub'], ['website', 'Website'], ['school', 'School'], ['degree', 'Degree'], ['major', 'Major'], ['gpa', 'GPA'], ['graduation', 'Graduation month', 'month'], ['authorized', 'Authorized to work in the US?', 'yn'], ['sponsorship', 'Need visa sponsorship, now or later?', 'yn']];
function renderMe() {
  $('resumes').replaceChildren(...S.resumes.map((r) => {
    const pick = el('input', { type: 'radio', name: 'resume', checked: r.id === S.activeResume });
    pick.onchange = async () => { S.activeResume = r.id; await store.set({ activeResume: r.id }); await useResume(r, false); };
    const del = el('button', { className: 'plain', textContent: 'Delete' });
    del.onclick = async () => { S.resumes = S.resumes.filter((x) => x !== r); if (S.activeResume === r.id) S.activeResume = (S.resumes[0] || {}).id || ''; await store.set({ resumes: S.resumes, activeResume: S.activeResume }); renderMe(); rerank(); };
    return el('li', {}, el('label', {}, pick, el('span', {}, r.name, el('small', { textContent: `Added ${day(r.added)}${r.id === S.activeResume ? ', used for matching and applications' : ''}` }))), del);
  }));
  document.querySelector('#details .grid').replaceChildren(...FORM.map(([k, label, type]) => {
    const n = type === 'yn' ? el('select', {}, ...['', 'Yes', 'No'].map((v) => el('option', { value: v, textContent: v || 'Leave for me to answer' }))) : el('input', { type: type || 'text' });
    n.name = k; n.value = S.me[k] || '';
    return el('label', {}, label, n);
  }));
  const skills = profile().skills;
  $('skillsCard').hidden = !skills.length; $('skills').textContent = skills.join(', ');
  const keys = Object.keys(S.answers).sort();
  $('answers').replaceChildren(...(keys.length ? keys.map((k) => { const x = el('button', { className: 'plain', textContent: 'Forget' }); x.onclick = async () => { delete S.answers[k]; await store.set({ answers: S.answers }); renderMe(); }; return el('li', {}, el('span', {}, `${k}: `, el('strong', { textContent: S.answers[k] })), x); }) : [el('li', { className: 'quiet', textContent: 'None yet.' })]));
}
// A new resume fills blanks and replaces what the last resume said, but keeps anything typed by hand
async function useResume(r) {
  const found = M.readResume(r.text);
  for (const [k] of FORM) if (found[k] && (!S.me[k] || S.me[k] === S.fromResume[k])) S.me[k] = found[k];
  S.fromResume = found;
  await store.set({ me: { ...S.me, maxDays: S.prefs.maxDays }, fromResume: found });
  renderMe(); rerank();
}
async function addFile(file) {
  if (!file) return;
  $('fileMsg').textContent = `Reading ${file.name}…`;
  try {
    const r = await ResumeFile.read(file);
    S.resumes = [r, ...S.resumes]; S.activeResume = r.id;
    await store.set({ resumes: S.resumes, activeResume: r.id });
    await useResume(r);
    $('fileMsg').textContent = `${file.name} is now used for matching and applications.`;
  } catch (e) { $('fileMsg').textContent = e.message; }
  $('file').value = '';
}

// ---- Wiring ----
function go(tab) {
  for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== tab;
  for (const b of document.querySelectorAll('nav button')) b.toggleAttribute('aria-current', b.dataset.tab === tab);
  history.replaceState(null, '', `#${tab}`);
}
(async () => {
  const got = await store.get(['me', 'prefs', 'resumes', 'activeResume', 'apps', 'answers', 'hidden', 'fromResume', 'lastSearch']);
  S = { me: {}, resumes: [], apps: {}, answers: {}, hidden: {}, fromResume: {}, ...got, prefs: { ...DEFAULTS, ...got.prefs } };
  const f = $('prefs');
  $('fields').replaceChildren(...M.FIELDS.map((x) => el('label', {}, el('input', { type: 'checkbox', name: 'fields', value: x.id, checked: S.prefs.fields.includes(x.id) }), x.label)));
  for (const n of f.elements) if (n.name && n.name !== 'fields') n.type === 'checkbox' ? n.checked = S.prefs[n.name] : n.value = S.prefs[n.name];
  f.onsubmit = (e) => e.preventDefault();
  f.onchange = async (e) => {
    const was = S.prefs;
    S.prefs = { ...was, fields: [...f.querySelectorAll('[name=fields]:checked')].map((x) => x.value) };
    for (const n of f.elements) if (n.name && n.name !== 'fields') S.prefs[n.name] = n.type === 'checkbox' ? n.checked : /^max/.test(n.name) ? +n.value : n.value;
    S.me.maxDays = S.prefs.maxDays;
    await store.set({ prefs: S.prefs, me: S.me });
    if (/newGrad|interns|companies/.test(e.target.name) && raw.length) search(); else rerank();
  };
  $('details').onsubmit = (e) => e.preventDefault();
  $('details').oninput = (e) => { S.me[e.target.name] = e.target.value.trim(); store.set({ me: { ...S.me, maxDays: S.prefs.maxDays } }); };
  $('details').onchange = () => rerank();
  $('file').onchange = () => addFile($('file').files[0]);
  for (const t of ['dragover', 'dragleave', 'drop']) $('drop').addEventListener(t, (e) => { e.preventDefault(); $('drop').classList.toggle('over', t === 'dragover'); if (t === 'drop') addFile(e.dataTransfer.files[0]); });
  $('search').onclick = search;
  $('more').onclick = () => { shown += 30; renderMatches(); };
  $('batch').lastElementChild.onclick = () => prepare(ranked.filter((j) => picked.has(j.id)));
  for (const b of document.querySelectorAll('nav button')) b.onclick = () => go(b.dataset.tab);
  chrome.storage.onChanged.addListener((c) => { if (c.apps) { S.apps = c.apps.newValue || {}; renderApps(); } if (c.answers) { S.answers = c.answers.newValue || {}; renderMe(); } });
  raw = (S.lastSearch || {}).raw || [];
  renderMe(); renderApps(); rerank();
  const tab = location.hash.slice(1);
  go(['matches', 'apps', 'me'].includes(tab) ? tab : S.resumes.length ? 'matches' : 'me');
  if (S.resumes.length && (!S.lastSearch || Date.now() - S.lastSearch.at > 12 * 36e5)) search();
})();
