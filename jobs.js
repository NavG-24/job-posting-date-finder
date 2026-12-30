const $ = (id) => document.getElementById(id), M = globalThis.JobMatch;
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.flat().filter((k) => k != null && k !== false && k !== '')); return n; };
const icon = globalThis.jobIcon, FIELD_ICONS = ['software', 'embedded', 'hardware', 'ml', 'data', 'product', 'quant'];
const patch = (field) => el('div', { className: 'patch' }, icon(FIELD_ICONS.includes(field) ? field : 'briefcase'));
const store = chrome.storage.local;
const day = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: new Date(t).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
const ago = (t) => { const n = Math.max(0, Math.floor((Date.now() - t) / 864e5)); return n === 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`; };
const DEFAULTS = { fields: ['software', 'embedded', 'hardware', 'ml'], maxDays: 7, maxYears: 2, usOnly: true, noRemote: true, interns: false, skip: [], places: '', keywords: '', companies: '' };

let COMPANIES = [], S = {}, raw = [], ranked = [], shown = 30, problems = [];
const picked = new Set();
const resumeNow = () => S.resumes.find((r) => r.id === S.activeResume);
const list = (s) => String(s || '').split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
function profile() {
  const skills = M.skillsIn((resumeNow() || {}).text || '');
  return { ...S.me, ...S.prefs, places: list(S.prefs.places), keywords: list(S.prefs.keywords), skills, strength: M.fieldStrength(skills) };
}

// ---- Matches ----
const getJson = async (url) => { const r = await fetch(url, { credentials: 'omit', cache: 'no-cache', signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new Error(r.status); return r.json(); };
const post = async (url, body) => { const r = await fetch(url, { method: 'POST', credentials: 'omit', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(r.status); return r.json(); };
const web = { json: getJson, text: async (url) => { const r = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(r.status); return r.text(); } };
const siteOf = (link) => M.boardFrom(link) || JobSites.siteFrom(link);
const pool = (n, items, fn) => { const q = [...items]; return Promise.all(Array.from({ length: n }, async () => { while (q.length) await fn(q.shift()); })); };
function companies() {
  const own = String(S.prefs.companies || '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => ({ link: l, own: true, ...siteOf(l) }));
  return [...own, ...COMPANIES.filter(([name]) => !S.prefs.skip.includes(name)).map(([name, link]) => ({ link, ...siteOf(link), name }))];
}
async function openings(c) {
  const fresh = (j) => Date.now() - (j.posted || j.created || 0) < (S.prefs.maxDays + 1) * 864e5;
  if (c.sys) return JobSites.list(c, web, S.prefs.maxDays);
  if (c.ats !== 'workday') return M.fromBoard(c, await getJson(M.boardUrl(c, true))).filter(fresh);
  const out = []; // newest first, so stop at the first page with nothing recent
  for (let offset = 0; offset < 400; offset += 20) {
    const page = M.fromWorkday(c, await post(`${c.api}/jobs`, { appliedFacets: {}, limit: 20, offset, searchText: '' }));
    out.push(...page.filter(fresh));
    if (page.length < 20 || !page.some(fresh)) break;
  }
  return out;
}
async function search() {
  if (!resumeNow()) return go('me');
  $('search').disabled = true;
  problems = []; raw = []; picked.clear();
  const todo = companies(); let n = 0;
  await pool(12, todo, async (c) => {
    const run = async () => { if (!c.ats && !c.sys) throw 0; raw.push(...await openings(c)); };
    try { await run().catch(async () => { await new Promise((r) => setTimeout(r, 2000)); await run(); }); } catch { problems.push(c.name || c.link); }
    $('summary').textContent = `Checking company sites: ${++n} of ${todo.length}…`;
  });
  raw = [...new Map(raw.filter((j) => /^https:\/\//.test(j.url || '')).map((j) => [M.key(j), j])).values()];
  shown = 30; rerank();
  // Read the full posting for the best matches, then sort again
  const byKey = new Map(raw.map((j) => [M.key(j), j])), unread = ranked.filter((j) => !j.description && j.api), slow = (j) => j.sys === 'eightfold';
  const read = [...unread.filter(slow).slice(0, 15), ...unread.filter((j) => !slow(j)).slice(0, 300)]; let r = 0;
  await pool(8, read, async (j) => {
    try { Object.assign(byKey.get(j.id) || {}, j.sys ? await JobSites.detail(j, web) : M.detail(await getJson(j.api))); } catch { /* the title and place still stand */ }
    $('summary').textContent = `Reading job descriptions: ${++r} of ${read.length}…`;
  });
  rerank();
  await store.set({ lastSearch: { at: Date.now(), problems, raw: ranked.slice(0, 400).map(({ match, ...j }) => ({ ...j, description: (j.description || '').slice(0, 12000) })) } });
  $('search').disabled = false;
}
function rerank() {
  ranked = M.rank(raw, profile()).filter((j) => !S.hidden[j.id] && !S.apps[j.id]);
  renderMatches();
}
const fit = (n) => n >= 70 ? 'Strong match' : n >= 50 ? 'Good match' : 'Possible match';
function renderMatches() {
  $('search').lastElementChild.textContent = raw.length ? 'Refresh' : 'Find jobs';
  $('summary').title = problems.join(', ');
  $('summary').textContent = !resumeNow() ? 'Add a resume first, and this page will rank jobs against it.'
    : !raw.length && !problems.length ? 'Press Find jobs to search.'
      : `${ranked.length} ${ranked.length === 1 ? 'job fits' : 'jobs fit'} your resume and limits.${problems.length ? ` No answer today from ${problems.length > 4 ? `${problems.length} company sites` : problems.join(', ')}.` : ''}`;
  $('list').replaceChildren(...ranked.slice(0, shown).map((j) => {
    const box = el('input', { type: 'checkbox', checked: picked.has(j.id), ariaLabel: `Select ${j.title} at ${j.company}` });
    box.onchange = () => { box.checked ? picked.add(j.id) : picked.delete(j.id); renderBatch(); };
    const when = j.posted ? `Posted ${ago(j.posted)}` : j.created ? `Created ${ago(j.created)}` : '';
    const places = j.match.locations, prep = el('button', { className: 'alt', textContent: 'Prepare application' }), hide = el('button', { className: 'plain', textContent: 'Hide' });
    prep.onclick = () => prepare([j]);
    hide.onclick = async () => { S.hidden[j.id] = 1; await store.set({ hidden: S.hidden }); picked.delete(j.id); rerank(); };
    const where = places.slice(0, 3).join('; ') + (places.length > 3 ? ` and ${places.length - 3} more` : ''), n = j.match.score;
    return el('li', {}, box, patch(j.match.field), el('div', {}, el('h3', {}, el('a', { href: j.url, target: '_blank', rel: 'noreferrer', textContent: j.title })),
      el('p', { className: 'meta' }, el('span', {}, icon('building'), j.company), where && el('span', {}, icon('pin'), where), when && el('span', {}, icon('clock'), when)),
      el('p', { className: 'why', textContent: [...j.match.reasons, j.match.shared.length && `Uses your ${j.match.shared.slice(0, 6).join(', ')}`, j.match.missing.length && `also wants ${j.match.missing.slice(0, 4).join(', ')}`].filter(Boolean).join(' · ') })),
    el('div', { className: 'side' }, el('span', { className: `stamp ${n >= 70 ? 'strong' : n >= 50 ? 'good' : ''}`, textContent: fit(n) }), el('div', { className: 'actions' }, hide, prep)));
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
  for (const j of jobs) apps[j.id] = { id: j.id, title: j.title, company: j.company, url: j.url, applyUrl: M.applyUrl(j.url), field: j.match.field, locations: j.match.locations, resumeId: S.activeResume, letter: M.letter(j, me), status: 'draft', created: Date.now(), date: j.posted ? { kind: 'posted', time: j.posted } : null };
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
    const open = el('button', { className: a.status === 'submitted' ? 'alt' : a.status === 'review' ? 'go pop' : 'go', textContent: a.status === 'review' ? 'Review and approve' : a.status === 'submitted' ? 'Open page' : a.status === 'sent' ? 'Check the page' : 'Fill in the form' });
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
    const where = (a.locations || []).slice(0, 2).join('; ');
    return el('div', { className: 'card' }, patch(a.field), el('div', {}, el('h3', { textContent: a.title }), el('p', { className: 'meta' }, el('span', {}, icon('building'), a.company), where && el('span', {}, icon('pin'), where)),
      el('p', { className: 'hand state', textContent: a.status === 'submitted' ? `Submitted ${day(a.submittedAt)}` : a.status === 'review' ? (a.error || (!a.fields ? 'Open it to reach the form. The site may ask you to sign in or press Apply first.' : `${a.filled} ${a.filled === 1 ? 'answer' : 'answers'} filled in${m.length ? `, ${m.length} left for you` : '. Ready for your approval'}`)) : STATUS[a.status] }),
      a.warning && unsent && el('p', { className: 'warn', textContent: a.warning }),
      a.status === 'review' && m.length ? el('ul', { className: 'needs' }, ...m.slice(0, 8).map((t) => el('li', { textContent: t }))) : '',
      unsent && el('details', {}, el('summary', { textContent: 'Resume and cover letter' }), el('p', { className: 'pickResume' }, 'Resume: ', which), letter, el('p', { className: 'quiet', textContent: 'The letter is used only if the form has a box for one. If the form is already open, change it there.' })),
      el('div', { className: 'actions' }, open, drop)));
  };
  const group = (title, items) => items.length ? [el('h2', {}, icon(title === 'Submitted' ? 'check' : 'calendar'), title), ...items.map(card)] : [];
  $('queue').replaceChildren(...(all.length ? [...group('Waiting for you', all.filter((a) => a.status !== 'submitted')), ...group('Submitted', all.filter((a) => a.status === 'submitted'))]
    : [el('div', { className: 'card empty' }, el('div', {}, icon('plane'), el('p', { textContent: 'No applications yet. Prepare one from Matches, or open any job’s application form and click the extension’s icon.' })))]));
}

// ---- Resume and details ----
const FORM = [['firstName', 'First name'], ['lastName', 'Last name'], ['email', 'Email'], ['phone', 'Phone'], ['address', 'Street address'], ['city', 'City and state'], ['zip', 'ZIP code'], ['country', 'Country you live in'], ['linkedin', 'LinkedIn'], ['github', 'GitHub'], ['website', 'Website'], ['skillList', 'Skills to list on forms'], ['authorized', 'Authorized to work in the US?', 'yn'], ['sponsorship', 'Need visa sponsorship, now or later?', 'yn']];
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
  renderEntries('education'); renderEntries('jobs');
  $('gpaPrivate').checked = S.me.gpaPrivate !== false;
  $('gpaNote').hidden = S.me.gpaPrivate === false || !/\bg\.?p\.?a\b/i.test((resumeNow() || {}).text || '');
  const skills = profile().skills;
  $('skillsCard').hidden = !skills.length; $('skills').replaceChildren(...skills.map((x) => el('span', { textContent: x })));
  const keys = Object.keys(S.answers).sort();
  $('answers').replaceChildren(...(keys.length ? keys.map((k) => { const x = el('button', { className: 'plain', textContent: 'Forget' }); x.onclick = async () => { delete S.answers[k]; await store.set({ answers: S.answers }); renderMe(); }; return el('li', {}, el('span', {}, `${k}: `, el('strong', { textContent: S.answers[k] })), x); }) : [el('li', { className: 'quiet', textContent: 'None yet.' })]));
}
const saveMe = () => store.set({ me: { ...S.me, maxDays: S.prefs.maxDays } });
// Jobs and schools: one folding entry each, saved as you type
const ENTRY = {
  jobs: { box: 'history', blank: { use: true, title: '', company: '', location: '', from: '', to: '', current: false, about: '' }, name: (j) => [j.title || 'New job', j.company],
    fields: [['title', 'Job title'], ['company', 'Company'], ['location', 'Location'], ['current', 'I currently work here', 'tick'], ['from', 'From', 'month'], ['to', 'To', 'month'], ['about', 'What you did', 'long']],
    needs: (j) => [!j.title && 'job title', !j.company && 'company', !j.from && 'start date', !j.to && !j.current && 'end date'] },
  education: { box: 'education', blank: { use: true, school: '', degree: '', major: '', gpa: '', from: '', to: '' }, name: (e) => [e.school || 'New school', e.degree],
    fields: [['school', 'School'], ['degree', 'Degree'], ['major', 'Field of study'], ['gpa', 'GPA'], ['from', 'From', 'month'], ['to', 'To, or expected', 'month']],
    needs: (e) => [!e.school && 'school', !e.degree && 'degree', !e.major && 'field of study', !e.to && 'end date'] },
};
// Single-school forms, matching and letters read the first ticked school
function useSchool() {
  const e = (S.me.education || []).find((x) => x.use && x.school) || {};
  Object.assign(S.me, { school: e.school || '', degree: e.degree || '', major: e.major || '', gpa: e.gpa || '', schoolStart: e.from || '', graduation: e.to || '' });
}
function renderEntries(kind) {
  const K = ENTRY[kind], items = S.me[kind] || [];
  const save = () => { if (kind === 'education') useSchool(); return saveMe(); };
  const wasOpen = [...$(K.box).children].map((n) => n.open);
  $(K.box).replaceChildren(...items.map((x, i) => {
    const note = el('small'), title = el('span');
    const label = () => {
      const miss = K.needs(x).filter(Boolean);
      title.textContent = K.name(x).filter(Boolean).join(', ');
      note.textContent = !x.use ? 'Not added to forms' : miss.length ? `Still needs: ${miss.join(', ')}` : 'Ready for forms';
      note.className = x.use && miss.length ? 'warn' : '';
    };
    const input = ([k, text, type]) => {
      if (type === 'tick') { const n = el('input', { type: 'checkbox', checked: !!x[k] }); n.onchange = () => { x[k] = n.checked; if (k === 'current' && n.checked) x.to = ''; save(); renderEntries(kind); if (kind === 'education') rerank(); }; return el('label', { className: 'tick' }, n, text); }
      const n = type === 'long' ? el('textarea', { rows: 4, value: x[k] || '' }) : el('input', { type: type || 'text', value: x[k] || '' });
      n.oninput = () => { x[k] = n.value.trim(); save(); label(); };
      if (kind === 'education') n.onchange = () => rerank();
      if (k === 'to') n.disabled = !!x.current;
      return el('label', { className: type === 'long' ? 'about' : '' }, text, n);
    };
    const del = el('button', { type: 'button', className: 'plain', textContent: 'Remove' }); del.onclick = () => { items.splice(i, 1); save(); renderEntries(kind); };
    label();
    return el('details', { className: 'job', open: wasOpen.length === items.length ? wasOpen[i] : !K.name(x)[1] }, el('summary', {}, title, note), input(['use', kind === 'jobs' ? 'Add this job to forms' : 'Add this school to forms', 'tick']),
      el('div', { className: 'grid' }, ...K.fields.filter((f) => f[2] !== 'long').map(input)), ...K.fields.filter((f) => f[2] === 'long').map(input), del);
  }));
  if (!items.length) $(K.box).replaceChildren(el('p', { className: 'quiet', textContent: kind === 'jobs' ? 'No jobs found in your resume. Add them here once.' : 'No school found in your resume. Add it here once.' }));
}
// A new resume fills blanks and replaces what the last resume said, but keeps anything typed by hand
async function useResume(r) {
  const found = M.readResume(r.text);
  for (const [k] of FORM) if (found[k] && (!S.me[k] || S.me[k] === S.fromResume[k])) S.me[k] = found[k];
  const kept = S.me.education ? null : { school: S.me.school, degree: S.me.degree, major: S.me.major, gpa: S.me.gpa, from: S.me.schoolStart, to: S.me.graduation };
  if (!S.me.education || JSON.stringify(S.me.education) === JSON.stringify(S.fromResume.education)) S.me.education = structuredClone(found.education);
  // Details typed before schools had their own section carry over
  if (kept && kept.school) { S.me.education[0] ||= { ...ENTRY.education.blank }; for (const k in kept) if (kept[k]) S.me.education[0][k] = kept[k]; }
  useSchool();
  if (!S.me.jobs || JSON.stringify(S.me.jobs) === JSON.stringify(S.fromResume.jobs)) S.me.jobs = structuredClone(found.jobs);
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
    $('fileMsg').textContent = `${file.name} is now used for matching and applications. Check the education and work history below once.`;
  } catch (e) { $('fileMsg').textContent = e.message; }
  $('file').value = '';
}

// ---- Wiring ----
function go(tab) {
  for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== tab;
  for (const b of document.querySelectorAll('nav button')) b.toggleAttribute('aria-current', b.dataset.tab === tab);
  history.replaceState(null, '', `#${tab}`);
  scrollTo(0, 0);
}
(async () => {
  COMPANIES = await (await fetch('companies.json')).json();
  const got = await store.get(['me', 'prefs', 'resumes', 'activeResume', 'apps', 'answers', 'hidden', 'fromResume', 'lastSearch']);
  S = { me: {}, resumes: [], apps: {}, answers: {}, hidden: {}, fromResume: {}, ...got, prefs: { ...DEFAULTS, ...got.prefs } };
  const f = $('prefs');
  $('fields').replaceChildren(...M.FIELDS.map((x) => el('label', {}, el('input', { type: 'checkbox', name: 'fields', value: x.id, checked: S.prefs.fields.includes(x.id) }), icon(x.id), x.label)));
  for (const n of f.elements) if (n.name && !/^(?:fields|company)$/.test(n.name)) n.type === 'checkbox' ? n.checked = S.prefs[n.name] : n.value = S.prefs[n.name];
  // Which built-in companies to check
  const names = [...new Set(COMPANIES.map((c) => c[0]))].sort((a, b) => a.localeCompare(b));
  const count = () => { $('companyCount').textContent = `Companies searched (${names.length - S.prefs.skip.length})`; };
  $('companyList').replaceChildren(...names.map((name) => el('label', {}, el('input', { type: 'checkbox', name: 'company', value: name, checked: !S.prefs.skip.includes(name) }), name)));
  $('companyFind').oninput = (e) => { e.stopPropagation(); const q = $('companyFind').value.toLowerCase(); for (const l of $('companyList').children) l.hidden = !l.textContent.toLowerCase().includes(q); };
  $('companyFind').onchange = (e) => e.stopPropagation();
  count();
  f.onsubmit = (e) => e.preventDefault();
  f.onchange = async (e) => {
    const was = S.prefs;
    S.prefs = { ...was, fields: [...f.querySelectorAll('[name=fields]:checked')].map((x) => x.value) };
    for (const n of f.elements) if (n.name && !/^(?:fields|company)$/.test(n.name)) S.prefs[n.name] = n.type === 'checkbox' ? n.checked : /^max/.test(n.name) ? +n.value : n.value;
    S.prefs.skip = [...f.querySelectorAll('[name=company]:not(:checked)')].map((x) => x.value); count();
    S.me.maxDays = S.prefs.maxDays;
    await store.set({ prefs: S.prefs, me: S.me });
    if (/companies|maxDays/.test(e.target.name) && raw.length) search(); else rerank();
  };
  $('details').onsubmit = (e) => e.preventDefault();
  $('details').oninput = (e) => { S.me[e.target.name] = e.target.value.trim(); store.set({ me: { ...S.me, maxDays: S.prefs.maxDays } }); };
  $('details').onchange = () => rerank();
  $('file').onchange = () => addFile($('file').files[0]);
  for (const t of ['dragover', 'dragleave', 'drop']) $('drop').addEventListener(t, (e) => { e.preventDefault(); $('drop').classList.toggle('over', t === 'dragover'); if (t === 'drop') addFile(e.dataTransfer.files[0]); });
  $('addJob').onclick = () => { S.me.jobs = [...(S.me.jobs || []), { ...ENTRY.jobs.blank }]; saveMe(); renderEntries('jobs'); };
  $('addSchool').onclick = () => { S.me.education = [...(S.me.education || []), { ...ENTRY.education.blank }]; saveMe(); renderEntries('education'); };
  $('rereadSchools').onclick = () => { S.me.education = M.readEducation((resumeNow() || {}).text); useSchool(); saveMe(); renderEntries('education'); rerank(); };
  $('gpaPrivate').onchange = () => { S.me.gpaPrivate = $('gpaPrivate').checked; saveMe(); renderMe(); };
  $('rereadJobs').onclick = () => { S.me.jobs = M.readJobs((resumeNow() || {}).text); saveMe(); renderEntries('jobs'); };
  $('search').onclick = search;
  $('more').onclick = () => { shown += 30; renderMatches(); };
  $('batch').lastElementChild.onclick = () => prepare(ranked.filter((j) => picked.has(j.id)));
  for (const b of document.querySelectorAll('nav button')) b.onclick = () => go(b.dataset.tab);
  chrome.storage.onChanged.addListener((c) => { if (c.apps) { S.apps = c.apps.newValue || {}; renderApps(); } if (c.answers) { S.answers = c.answers.newValue || {}; renderMe(); } });
  raw = (S.lastSearch || {}).raw || []; problems = (S.lastSearch || {}).problems || [];
  if (resumeNow() && !(S.me.jobs && S.me.education)) await useResume(resumeNow()); // resumes added before work history was read
  renderMe(); renderApps(); rerank();
  const tab = location.hash.slice(1);
  go(['matches', 'apps', 'me'].includes(tab) ? tab : S.resumes.length ? 'matches' : 'me');
  if (S.resumes.length && (!S.lastSearch || Date.now() - S.lastSearch.at > 12 * 36e5)) search();
})();
