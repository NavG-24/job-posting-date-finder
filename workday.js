// Workday's application steps: menus that are buttons, dates split into boxes, search-and-pick lists,
// and work history entered one job at a time. Loaded after apply.js, in the same page.
(() => {
  if (globalThis.JobWorkday || !globalThis.JobApply) return;
  const { clean, visible, sleep, labelOf, setValue, plainQuestions, same, isCountry, countryOf, US, corrected } = globalThis.JobApply.tools;
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const auto = (id) => `[data-automation-id="${id}"]`;
  const text = (n) => clean(n && n.textContent);
  const until = async (fn, ms = 4000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) { const v = fn(); if (v) return v; } return null; };
  const words = (s) => clean(s).toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9+#]+/g, ' ').trim().replace(/ js$/, '');

  const active = () => /\.myworkday(?:jobs|site)\.com$/.test(location.hostname) && !!document.querySelector(`${auto('applyFlowPage')}, ${auto('progressBar')}, ${auto('pageFooterNextButton')}`);
  // The name of the step showing now; empty while the page is changing
  function step() {
    const on = document.querySelector(auto('progressBarActiveStep')), page = document.querySelector('[data-automation-id^="applyFlow"][data-automation-id$="Page"]:not([data-automation-id="applyFlowPage"])');
    return [text(on), page && page.dataset.automationId].filter(Boolean).join('|');
  }

  // ---- Reading the page ----
  const headings = () => $$('h1, h2, h3, h4, h5, [role="heading"]').filter((h) => visible(h));
  const SECTION = /^(?:work experience|education|certifications?|languages|skills|resume\s*\/\s*cv|resume|websites?|social network urls?)$/i;
  // The largest box around a heading that doesn't reach into the next section or entry
  function boxOf(h, stop) {
    let box = h;
    for (let p = h.parentElement; p && p !== document.body; p = p.parentElement) {
      if (headings().some((x) => x !== h && stop.test(text(x)) && p.contains(x))) break;
      box = p;
    }
    return box;
  }
  const section = (re) => { const h = headings().find((x) => re.test(text(x))); return h ? boxOf(h, SECTION) : null; };
  const ENTRY = /^(?:work experience|education|websites?|certifications?|languages?) \d+$/i;
  const entries = (kind) => headings().filter((h) => new RegExp(`^${kind} \\d+$`, 'i').test(text(h))).map((h) => ({ name: text(h), box: boxOf(h, new RegExp(`${ENTRY.source}|${SECTION.source}`, 'i')) }));
  // One question's wrapper inside an entry, found by its label
  const field = (box, re) => $$('[data-automation-id^="formField-"]', box).find((f) => re.test(clean((f.querySelector('label, legend') || {}).textContent))) ||
    (() => { const l = $$('label, legend', box).find((x) => re.test(text(x))); return l ? l.closest('fieldset') || (l.control || document.getElementById(l.htmlFor) || l).parentElement : null; })();
  const parts = (f) => ({ month: f.querySelector('[data-automation-id="dateSectionMonth-input"], [id$="dateSectionMonth-input"]'), day: f.querySelector('[data-automation-id="dateSectionDay-input"], [id$="dateSectionDay-input"]'), year: f.querySelector('[data-automation-id="dateSectionYear-input"], [id$="dateSectionYear-input"]') });
  const dateValue = (f) => { const v = Object.values(parts(f)).filter(Boolean).map((n) => n.value || n.getAttribute('aria-valuetext') || ''); return v.length && v.every((x) => /\d/.test(x)) ? v.join('/') : ''; };
  const chips = (box) => $$(auto('selectedItem'), box).map(text).filter(Boolean);
  const menuValue = (b) => { const t = text(b); return /^select one$|^select$/i.test(t) ? '' : t; };
  const attached = (box, name) => !!box && (!!box.querySelector(`${auto('delete-file')}, ${auto('file-upload-successful')}, ${auto('file-upload-item')}`) || (!!name && box.textContent.includes(name)));
  const need = (f, n) => (n && (n.required || n.getAttribute('aria-required') === 'true')) || /[*✱]/.test((f && f.querySelector('label, legend') || {}).textContent || '') || / required$/i.test((n && n.getAttribute('aria-label')) || '');

  function questions() {
    // Signing in is the person's own step
    if ($$('input[type="password"]').some(visible)) return [];
    const out = [], own = [...entries('work experience'), ...entries('education'), ...entries('websites?')], inside = (n) => own.find((e) => e.box.contains(n));
    const tag = (q) => { const e = inside(q.n); return e ? { ...q, own: true, where: e.name } : q; };
    const dates = new Set(), lists = new Set();
    for (const n of $$('[data-automation-id^="dateSection"][data-automation-id$="-input"], [id*="dateSection"][id$="-input"]')) {
      const f = n.closest('[data-automation-id^="formField-"], fieldset') || n.parentElement.parentElement;
      if (dates.has(f) || !visible(f)) continue;
      dates.add(f);
      out.push(tag({ kind: 'date', n, own: true, label: clean((f.querySelector('legend, label') || {}).textContent), required: need(f, n), value: () => dateValue(f) }));
    }
    for (const c of $$(auto('multiSelectContainer'))) {
      const f = c.closest('[data-automation-id^="formField-"]') || c.parentElement, n = c.querySelector('input') || c;
      if (!visible(f)) continue;
      lists.add(c);
      out.push(tag({ kind: 'list', n, own: true, label: clean((f.querySelector('label, legend') || {}).textContent) || labelOf(n), required: need(f, n), value: () => chips(f).join(', ') }));
    }
    for (const b of $$('button[aria-haspopup="listbox"]')) {
      const f = b.closest('[data-automation-id^="formField-"]');
      if (!visible(b) || b.disabled || [...lists].some((c) => c.contains(b))) continue;
      out.push(tag({ kind: 'menu', n: b, label: clean((f && f.querySelector('label, legend') || {}).textContent) || labelOf(b), required: need(f, b), value: () => menuValue(b) }));
    }
    const cv = section(/^resume/i);
    for (const q of plainQuestions()) {
      if ([...dates, ...lists].some((x) => x.contains(q.n)) || q.kind === 'file') continue;
      out.push(tag(q));
    }
    for (const n of $$('input[type="file"]')) {
      const box = cv && cv.contains(n) ? cv : n.parentElement.parentElement;
      if (visible(box)) out.push({ kind: 'file', n, own: true, label: cv === box ? 'Resume/CV' : labelOf(n), required: /\*|required/i.test(box.textContent), value: () => attached(box, n.dataset.jobDraft) ? 'attached' : '' });
    }
    return out.sort((a, b) => (a.n.compareDocumentPosition(b.n) & 4 ? -1 : 1));
  }

  // ---- Filling ----
  // Opens a menu and presses the option that find(list of texts) points to
  async function choose(b, find) {
    const mine = () => { const l = document.getElementById(b.getAttribute('aria-controls') || ''); return (l ? $$('[role="option"]', l) : $$(`[role="listbox"]:not(${auto('selectedItemList')}) [role="option"]`)).filter(visible); };
    b.click();
    const opts = await until(() => { const o = mine(); return o.length && o; }, 3000) || [];
    const hit = opts[find(opts.map(text))];
    if (hit) { hit.click(); await sleep(250); return true; }
    if (b.getAttribute('aria-expanded') === 'true') b.click();
    return false;
  }
  // Which of a company's degree names means the same as the resume's
  function degreeIndex(options, want) {
    const w = String(want || '').toLowerCase(), o = options.map((x) => x.toLowerCase());
    const level = /bachelor|^b\.?\s?[sae]/.test(w) ? /bachelor|\bb\.?\s?[sa]\.?\b|\bb\.?s\.?e\b/ : /master|^m\.?\s?[sae]/.test(w) ? /master|\bm\.?\s?[sa]\.?\b/ : /ph|doctor/.test(w) ? /ph\.?\s?d|doctor/ : /associate/.test(w) ? /associate/ : null;
    if (!level) return o.indexOf(w);
    const fits = o.map((x, i) => ({ x, i })).filter(({ x }) => level.test(x) && !/some|incomplete|not complete/.test(x));
    const kind = (w.match(/\bof (\w+)/) || [])[1], science = kind === 'science' ? /science|\b[bm]\.?\s?s\b/ : kind ? new RegExp(kind) : null;
    const best = fits.find(({ x }) => x === w) || (science && fits.find(({ x }) => science.test(x) && !/ in /.test(x))) || fits.find(({ x }) => !/ of |\ba\b|\bb\.?\s?a\b/.test(x)) || (fits.length === 1 && fits[0]);
    return best ? best.i : -1;
  }
  async function setDate(f, stamp) {
    if (!f || !stamp || dateValue(f)) return false;
    const [y, m] = stamp.split('-');
    // The year goes first: setting it redraws the month box
    for (let i = 0; i < 3 && !dateValue(f); i++) {
      let p = parts(f);
      if (p.year) { setValue(p.year, y); await sleep(120); p = parts(f); }
      if (p.month) { setValue(p.month, String(+m)); await sleep(120); }
    }
    return !!dateValue(f);
  }
  // Types into a search-and-pick list and takes a result only when it means the same thing
  async function search(f, want, loose) {
    const n = f.querySelector('input'), w = words(want);
    if (!n || chips(f).some((c) => words(c) === w)) return false;
    const type = (v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(n, v); n.dispatchEvent(new Event('input', { bubbles: true })); };
    const key = (k, code) => ['keydown', 'keypress', 'keyup'].forEach((t) => n.dispatchEvent(new KeyboardEvent(t, { key: k, code: k, keyCode: code, which: code, bubbles: true, cancelable: true })));
    const options = () => { const live = document.querySelector(auto('activeListContainer')); return $$(`${auto('promptOption')}, ${auto('promptLeafNode')}`, live || document).filter((o) => visible(o) && !o.closest(auto('selectedItem')) && !o.closest(auto('selectedItemList'))); };
    n.focus({ preventScroll: true }); n.click();
    await sleep(150);
    const old = options().map(text).join('|');
    type(want); key('Enter', 13);
    const find = () => { const o = options(), t = o.map((x) => words(text(x))); let i = t.indexOf(w); if (i < 0 && loose) i = t.findIndex((x) => x.startsWith(`${w} `) || x.endsWith(` ${w}`) || x.replace(/ and | /g, ' ').includes(w)); return o[i]; };
    let hit = null, same = '', still = 0;
    for (let i = 0; i < 24 && !hit; i++) {
      await sleep(200);
      if (chips(f).some((c) => words(c) === w)) return true; // a single result is picked for you
      const now = options().map(text).join('|');
      still = now && now !== old && now === same ? still + 1 : 0; same = now;
      // Wait for the results to stop changing before giving up on them
      hit = find();
      if (still > 4) break;
    }
    if (hit) { const before = chips(f).length; hit.click(); await until(() => chips(f).length > before, 1500); }
    const got = chips(f).length > 0 && !!hit;
    if (n.isConnected) { type(''); key('Escape', 27); n.blur(); }
    await sleep(150);
    return got;
  }
  async function put(f, v) {
    if (!f || !v) return 0;
    if (f.querySelector(auto('multiSelectContainer'))) return !chips(f).length && await search(f, v, true) ? 1 : 0;
    const n = f.querySelector('textarea, input:not([type="checkbox"]):not([type="hidden"])');
    if (!n || n.value.trim()) return 0;
    setValue(n, v); await sleep(60);
    return 1;
  }
  const valueIn = (box, re) => { const f = field(box, re), n = f && f.querySelector('input, textarea'); return f ? chips(f)[0] || (n && n.value.trim()) || '' : ''; };
  // Finds the entry for each item, or an empty one, or adds one. Entries someone else filled in are left alone.
  async function each(kind, heading, items, id, fill) {
    const all = () => entries(kind), sameAs = (a, b) => !!a && !!b && words(a) === words(b);
    const box = section(heading);
    if (!box || !items.length) return 0;
    let count = 0;
    const taken = new Set(); // two degrees from one school need two entries
    for (const item of items) {
      let at = all().findIndex((e, i) => !taken.has(i) && sameAs(valueIn(e.box, id.re), item[id.key]) && (!id.also || !valueIn(e.box, id.also.re) || sameAs(valueIn(e.box, id.also.re), item[id.also.key])));
      if (at < 0) at = all().findIndex((e, i) => !taken.has(i) && !valueIn(e.box, id.re) && (!id.also || !valueIn(e.box, id.also.re)));
      if (at < 0) {
        const known = all().every((e) => items.some((x) => sameAs(valueIn(e.box, id.re), x[id.key])));
        const add = known && $$('button', section(heading) || box).find((b) => visible(b) && !b.disabled && (b.dataset.automationId === 'add-button' || /^add(?: another)?$/i.test(text(b))));
        if (!add) break;
        const n = all().length;
        add.click();
        if (!await until(() => all().length > n)) break;
        await sleep(200);
        at = all().findIndex((e) => !valueIn(e.box, id.re) && (!id.also || !valueIn(e.box, id.also.re)));
        if (at < 0) break;
      }
      taken.add(at);
      // Looked up again for every field, because Workday redraws entries as they change
      count += await fill(item, (re) => { const e = all()[at]; return e ? field(e.box, re) : null; });
    }
    return count;
  }

  async function fill(me, resume) {
    let n = 0;
    if ($$('input[type="password"]').some(visible)) return 0;
    // Country goes first: changing it redraws the address questions
    const home = countryOf(me), where = questions().find((q) => q.kind === 'menu' && isCountry(q.label));
    if (home && where && !corrected.has('workday country')) {
      corrected.add('workday country'); corrected.add(where.label);
      if (!same(where.value(), home) && await choose(where.n, (list) => list.findIndex((t) => same(t, home)))) { n++; await sleep(1200); }
    }
    // The dialling code follows the phone number: a US number has ten digits, with or without +1
    const dial = questions().find((q) => q.kind === 'list' && /country.*phone|phone.*country/i.test(q.label));
    if (dial && US.test(home) && /^(?:\+?1)?\d{10}$/.test(String(me.phone || '').replace(/[^\d+]/g, '')) && !corrected.has('workday dial')) {
      corrected.add('workday dial');
      const box = dial.n.closest('[data-automation-id^="formField-"]') || dial.n.parentElement.parentElement;
      if (!US.test(dial.value()) && await search(box, 'United States of America', false)) n++;
    }
    const jobs = (me.jobs || []).filter((j) => j.use && j.title && j.company);
    n += await each('work experience', /^work experience$/i, jobs, { key: 'title', re: /^job title/i, also: { key: 'company', re: /^company/i } }, async (j, f) => {
      let c = await put(f(/^job title/i), j.title) + await put(f(/^company/i), j.company) + await put(f(/^location/i), j.location);
      const now = f(/currently work/i), tick = now && now.querySelector('input[type="checkbox"]');
      if (j.current && tick && !tick.checked) { tick.click(); c++; await sleep(250); }
      if (await setDate(f(/^from\b/i), j.from)) c++;
      if (!j.current && await setDate(f(/^to\b/i), j.to)) c++;
      return c + await put(f(/^role description|^description/i), j.about);
    });
    n += await each('education', /^education$/i, (me.education || []).filter((e) => e.use && e.school), { key: 'school', re: /^school/i }, async (e, f) => {
      let c = await put(f(/^school/i), e.school);
      const d = f(/^degree/i), b = d && d.querySelector('button[aria-haspopup="listbox"]');
      if (b && !menuValue(b) && e.degree && await choose(b, (list) => degreeIndex(list, e.degree))) c++;
      c += await put(f(/^field of study|^major/i), e.major) + await put(f(/overall result|\bgpa\b/i), e.gpa);
      if (await setDate(f(/^from\b/i), e.from)) c++;
      if (await setDate(f(/^to\b/i), e.to)) c++;
      return c;
    });
    const skills = section(/^skills$/i), list = skills && skills.querySelector(auto('multiSelectContainer'));
    if (list && !chips(skills).length) for (const s of String(me.skillList || '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 15)) {
      const now = section(/^skills$/i);
      if (now && await search(now, s, false)) n++;
    }
    const cv = section(/^resume/i), file = cv && cv.querySelector('input[type="file"]');
    if (resume && file && !attached(cv, resume.name)) {
      const dt = new DataTransfer();
      dt.items.add(new File([Uint8Array.from(atob(resume.data), (c) => c.charCodeAt(0))], resume.name, { type: resume.type }));
      file.files = dt.files; file.dataset.jobDraft = resume.name;
      file.dispatchEvent(new Event('input', { bubbles: true }));
      file.dispatchEvent(new Event('change', { bubbles: true }));
      if (await until(() => attached(section(/^resume/i), resume.name), 15000)) n++;
    }
    // LinkedIn usually has its own box; everything else goes under Websites
    const boxed = $$('label').some((l) => /linkedin/i.test(text(l)));
    const links = [me.website, me.github, !boxed && me.linkedin].filter(Boolean).map((u) => ({ url: /^https?:/i.test(u) ? u : `https://${u}` }));
    n += await each('websites?', /^websites?$/i, links, { key: 'url', re: /^url|^website/i }, async (l, f) => put(f(/^url|^website/i), l.url));
    return n;
  }

  // Only the last step's button sends the application; the others say Save and Continue
  const submitButton = () => $$(`${auto('pageFooterNextButton')}, ${auto('bottom-navigation-next-button')}`).find((b) => visible(b) && !b.disabled && /^submit(?: application)?$/i.test(text(b))) || null;
  globalThis.JobWorkday = { active, step, questions, fill, choose, submitButton, degreeIndex };
})();
