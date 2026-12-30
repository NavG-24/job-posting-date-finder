// Runs inside an application page, only after the person asks for a draft there.
// Fills in what it knows, lists what it doesn't, and shows the approval bar. It never submits by itself.
(() => {
  if (globalThis.JobApply) return;
  const clean = (s) => String(s || '').replace(/[\s\u00a0]+/g, ' ').replace(/[*✱]|\((?:required|optional)\)/gi, '').trim();
  const visible = (n) => { const r = n.getBoundingClientRect(), s = getComputedStyle(n); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // Personal and legal questions are always left to the person, even when an answer is known
  const PRIVATE = /\b(?:gender|sex|race|racial|ethnic\w*|hispanic|latin[oax]|veteran|military|disab\w+|orientation|pronouns?|transgender|lgbt\w*|religio\w+|age|birth|ssn|social security|passport|convict\w*|criminal|felony|password|clearance|drug)\b/i;
  const CONSENT = /\b(?:agree|consent|certif\w+|acknowledge|privacy|terms|signature|attest|authorize (?:the|us|you))\b/i;
  // Answers that only make sense for one employer are never reused
  const ONE_OFF = /\bwhy\b|cover letter|tell us|describe|explain|previously|\bever\b|current(?:ly)? (?:employ|work)|employed by|refer|relative|this (?:role|company|position)|\bour\b|\bus\b|start date|notice|\bg\.?p\.?a\b|grade point/i;
  const OTHER_COUNTRY = /\b(?:canada|uk|united kingdom|europe\w*|eu|ireland|india|germany|france|singapore|australia|japan|israel|mexico)\b/i;

  function labelOf(n) {
    const root = n.getRootNode();
    const byId = (ids) => (ids || '').split(/\s+/).map((i) => i && root.getElementById && root.getElementById(i)).filter(Boolean).map((e) => e.textContent).join(' ');
    let t = n.labels && n.labels.length ? [...n.labels].map((l) => l.textContent).join(' ') : '';
    t = clean(t) || clean(byId(n.getAttribute('aria-labelledby'))) || clean(n.getAttribute('aria-label'));
    if (!t || n.type === 'file' && /^(?:attach|upload|choose|browse)/i.test(t)) {
      for (let p = n.parentElement, i = 0; p && i < 6; p = p.parentElement, i++) {
        const l = p.querySelector('label, legend, .application-label, [class*="label" i], h3, h4');
        if (l && !l.contains(n) && clean(l.textContent) && !(n.type === 'file' && /^(?:attach|upload|choose|browse)/i.test(clean(l.textContent)))) { t = clean(l.textContent); break; }
      }
    }
    return clean(t || n.placeholder || n.name || n.id).slice(0, 300);
  }
  // The question a group of radio buttons or checkboxes answers
  function groupLabel(n) {
    const box = n.closest('fieldset, [role="radiogroup"], [role="group"]');
    if (box) {
      const by = box.getAttribute('aria-labelledby'), ref = by && box.getRootNode().getElementById(by.split(/\s+/)[0]);
      const t = clean((box.querySelector('legend') || ref || {}).textContent || box.getAttribute('aria-label') || (box.querySelector('label:not(:has(input))') || {}).textContent);
      if (t) return t;
    }
    for (let p = n.parentElement, i = 0; p && i < 6; p = p.parentElement, i++) {
      if (p.querySelectorAll('input').length < 2) continue;
      const l = [...p.querySelectorAll('legend, .application-label, [class*="label" i], label, p, h3, h4')].find((e) => !e.querySelector('input') && ![...p.querySelectorAll('input')].some((x) => [...(x.labels || [])].some((y) => y === e || y.contains(e))));
      if (l) return clean(l.textContent);
    }
    return clean(n.name);
  }
  const isRequired = (n, label) => n.required || n.getAttribute('aria-required') === 'true' || !!n.closest('[aria-required="true"], .required') ||
    (() => { const l = n.labels && n.labels[0]; return !!l && /[*✱]/.test(l.textContent); })() || /[*✱]\s*$/.test(label);

  function answerFor(label, n, me) {
    const l = label.toLowerCase(), hint = `${n.name || ''} ${n.id || ''}`.toLowerCase(), auto = (n.autocomplete || '').toLowerCase();
    const is = (re, h) => re.test(l) || (h && l.length < 3 && h.test(hint));
    if (PRIVATE.test(l) || CONSENT.test(l)) return null;
    if (/sponsor/.test(l)) return OTHER_COUNTRY.test(l) ? null : me.sponsorship;
    if (/(?:authori[sz]ed|eligible|legal(?:ly)?|right) .*\bwork\b|work authori[sz]ation/.test(l)) return OTHER_COUNTRY.test(l) || /status|type|which|what/.test(l) ? null : me.authorized;
    if (/preferred|nick|middle|maiden|pronounc/.test(l)) return null;
    if (auto === 'given-name' || is(/^(?:legal )?(?:first|given) name/, /first_?name/)) return me.firstName;
    if (auto === 'family-name' || is(/^(?:legal )?(?:last|family) name|^surname/, /last_?name/)) return me.lastName;
    if (/^(?:your )?(?:full |legal |candidate )*name$|^(?:first and last|full legal) name/.test(l)) return [me.firstName, me.lastName].filter(Boolean).join(' ');
    if (auto === 'email' || /^(?:your |confirm |personal )*e-?mail(?: address)?$/.test(l) || n.type === 'email') return me.email;
    if (/country code|extension/.test(l)) return null;
    if (auto === 'tel' || /^(?:your |mobile |cell |primary )*(?:phone|mobile)(?: number)?$/.test(l) || n.type === 'tel') return me.phone;
    if (/^city$/.test(l)) return (me.city || '').split(',')[0];
    if (/^(?:state|province|state\s*\/\s*province)$/.test(l)) return stateOf(me.city);
    if (/^(?:street )?address(?: line)?(?: 1)?$/.test(l)) return me.address;
    if (/^(?:postal|zip)(?: code)?(?:\s*\/\s*(?:postal|zip)(?: code)?)?$/.test(l)) return me.zip;
    if (isCountry(l)) return countryOf(me);
    if (/^phone (?:device )?type$/.test(l)) return 'Mobile';
    if (/linkedin/.test(l)) return me.linkedin;
    if (/github/.test(l)) return me.github;
    if (/portfolio|personal (?:web)?site|^website|other website/.test(l)) return me.website;
    if (/^(?:current )?(?:location|city)\b(?! .*(?:prefer|willing|office))/.test(l) || /where are you (?:currently )?(?:located|based)/.test(l)) return me.city;
    if (/^(?:school|university|college)(?: name)?\b/.test(l)) return me.school;
    if (/^degree/.test(l)) return me.degree;
    if (/^(?:discipline|major|field of study)/.test(l)) return me.major;
    if (/\bgpa\b/.test(l)) return me.gpa;
    if (/graduat/.test(l) && /date|when|month|year/.test(l) && me.graduation) {
      const [y, m] = me.graduation.split('-');
      if (n.type === 'month') return me.graduation;
      if (n.type === 'date') return null;
      return /year/.test(l) && !/month|date/.test(l) ? y : new Date(+y, m - 1, 15).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    }
    return null;
  }

  const STATES = 'AL Alabama,AK Alaska,AZ Arizona,AR Arkansas,CA California,CO Colorado,CT Connecticut,DE Delaware,DC District of Columbia,FL Florida,GA Georgia,HI Hawaii,ID Idaho,IL Illinois,IN Indiana,IA Iowa,KS Kansas,KY Kentucky,LA Louisiana,ME Maine,MD Maryland,MA Massachusetts,MI Michigan,MN Minnesota,MS Mississippi,MO Missouri,MT Montana,NE Nebraska,NV Nevada,NH New Hampshire,NJ New Jersey,NM New Mexico,NY New York,NC North Carolina,ND North Dakota,OH Ohio,OK Oklahoma,OR Oregon,PA Pennsylvania,RI Rhode Island,SC South Carolina,SD South Dakota,TN Tennessee,TX Texas,UT Utah,VT Vermont,VA Virginia,WA Washington,WV West Virginia,WI Wisconsin,WY Wyoming'.split(',');
  const stateOf = (city) => { const c = (String(city || '').match(/,\s*([A-Z]{2})\b/) || [])[1], s = c && STATES.find((x) => x.startsWith(`${c} `)); return s ? s.slice(3) : ''; };

  const isCountry = (label) => /^(?:country(?:\s*\/\s*(?:region|territory))?|country of residence|(?:what|which) country (?:do you|are you) .*(?:live|reside|located|based).*)$/i.test(label);
  const countryOf = (me) => me.country || (stateOf(me.city) ? 'United States' : '');
  const US = /^(?:the )?(?:united states(?: of america)?|u\.?s\.?(?:a\.?)?)(?: \((?:usa?|\+1)\)| \+1)?$/i;
  const corrected = new Set(); // questions whose starting country was already changed once; after that the person's choice stands

  function setValue(n, v) {
    const proto = n instanceof HTMLTextAreaElement ? HTMLTextAreaElement : n instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
    n.focus({ preventScroll: true });
    Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(n, v);
    n.dispatchEvent(new Event('input', { bubbles: true }));
    n.dispatchEvent(new Event('change', { bubbles: true }));
    n.blur();
  }
  const same = (option, want) => {
    const o = clean(option).toLowerCase(), w = String(want).toLowerCase();
    if (US.test(w)) return US.test(o); // not the Minor Outlying Islands
    return o === w || (/^(?:yes|no)$/.test(w) ? new RegExp(`^${w}\\b`).test(o) : o.startsWith(`${w},`) || o.startsWith(`${w} `) || (/^bachelor|^master/.test(w) && o.startsWith(w.slice(0, 6))));
  };
  const isCombo = (n) => n.getAttribute('role') === 'combobox' || /^(?:listbox|true)$/.test(n.getAttribute('aria-haspopup') || '');
  const comboValue = (n) => {
    if (n.value) return n.value;
    const box = n.closest('[class*="control"]') || n.parentElement;
    const v = box && box.querySelector('[class*="single-value" i], [class*="singleValue"], [class*="multi-value" i]');
    return v ? clean(v.textContent) : '';
  };
  async function pick(n, want) {
    const press = (e) => ['mousedown', 'mouseup', 'click'].forEach((t) => e.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, button: 0 })));
    const type = (v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(n, v); n.dispatchEvent(new Event('input', { bubbles: true })); };
    const key = (k) => n.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: k, bubbles: true, cancelable: true }));
    n.focus({ preventScroll: true });
    press(n);
    const isInput = n instanceof HTMLInputElement;
    if (!/^(?:yes|no)$/i.test(want) && isInput) type(want.split(',')[0]);
    let hit, stable = 0;
    for (let i = 0; i < 15 && !hit; i++) {
      await sleep(200);
      const list = document.getElementById(n.getAttribute('aria-controls') || n.getAttribute('aria-owns') || '');
      const opts = [...(list || document).querySelectorAll('[role="option"]')].filter(visible);
      hit = opts.find((o) => same(o.textContent, want));
      if (opts.length && ++stable > 5) break;
      // Tabs in the background get no focus events, so some menus need another nudge to open
      if (!opts.length && i === 1) key('ArrowDown');
      if (!opts.length && i === 3 && isInput) type(want.split(',')[0]);
    }
    if (hit) press(hit);
    else { if (isInput) type(''); key('Escape'); }
    n.blur();
    await sleep(50);
    return !!hit;
  }

  // Every question on the page, one entry per group of radio buttons
  const wd = () => globalThis.JobWorkday && globalThis.JobWorkday.active() ? globalThis.JobWorkday : null;
  function questions() {
    if (wd()) return wd().questions();
    return plainQuestions();
  }
  function plainQuestions() {
    const seen = new Set(), out = [];
    for (const n of document.querySelectorAll('input, textarea, select')) {
      if (/^(?:hidden|submit|button|reset|image|search)$/.test(n.type) || n.disabled || n.closest('#job-draft-bar')) continue;
      if (n.type === 'file' || n.type === 'radio' || n.type === 'checkbox' ? !visible(n.parentElement || n) && !visible(n.closest('div, fieldset, label') || n) : !visible(n)) continue;
      if (/recaptcha|hcaptcha|captcha/i.test(`${n.name} ${n.id}`)) continue;
      if (n.type === 'radio' || (n.type === 'checkbox' && n.name && document.querySelectorAll(`input[type="checkbox"][name="${CSS.escape(n.name)}"]`).length > 1)) {
        const k = `${n.type}:${n.name || groupLabel(n)}`;
        if (seen.has(k)) continue;
        seen.add(k);
        const all = n.name ? [...document.querySelectorAll(`input[type="${n.type}"][name="${CSS.escape(n.name)}"]`)] : [n];
        const label = groupLabel(n);
        out.push({ kind: n.type, n, all, label, required: all.some((x) => isRequired(x, '')) || !!(n.closest('fieldset, [role="radiogroup"]') || n).querySelector?.('legend .required, .required') });
        continue;
      }
      const label = labelOf(n);
      // react-select keeps a second, unlabelled input for validation only
      if (n.getAttribute('aria-hidden') === 'true' || (n.tabIndex < 0 && n.type !== 'file')) continue;
      out.push({ kind: n.type === 'file' ? 'file' : n.type === 'checkbox' ? 'checkbox' : n instanceof HTMLSelectElement ? 'select' : isCombo(n) ? 'combo' : 'text', n, label, required: isRequired(n, label) });
    }
    return out;
  }
  function valueOf(q) {
    if (q.value) return q.value();
    if (q.kind === 'radio' || (q.kind === 'checkbox' && q.all)) return q.all.filter((x) => x.checked).map((x) => labelOf(x)).join(', ');
    if (q.kind === 'checkbox') return q.n.checked ? 'Yes' : '';
    if (q.kind === 'file') return q.n.files.length ? q.n.files[0].name : q.n.dataset.jobDraft || '';
    if (q.kind === 'select') return q.n.value ? clean((q.n.selectedOptions[0] || {}).textContent) : '';
    if (q.kind === 'combo') return comboValue(q.n);
    return q.n.value.trim();
  }
  const isPrivate = (l) => PRIVATE.test(l) || CONSENT.test(l);

  const okHere = (a) => !a || (location.protocol === 'https:' && (a.exact.includes(location.host) || a.under.some((h) => location.host.endsWith(`.${h}`))));
  // Text boxes a person can't see are traps for form fillers
  const hiddenTrap = (n) => { const r = n.getBoundingClientRect(); if (r.right + scrollX < 0 || r.bottom + scrollY < 0) return true; for (let p = n, i = 0; p && i < 4; p = p.parentElement, i++) if (getComputedStyle(p).opacity === '0') return true; return false; };

  async function fill({ allow, me, resume, letter, answers }) {
    if (!okHere(allow)) return { filled: 0, fields: 0, missing: [], canSubmit: false, done: false };
    let filled = wd() ? await wd().fill(me, resume) : 0;
    for (const q of questions()) {
      const { n, label } = q;
      // Sites often start on the country they think the visitor is in
      const wrongCountry = isCountry(label) && valueOf(q) && countryOf(me) && !same(valueOf(q), countryOf(me)) && !corrected.has(label);
      if (isCountry(label)) corrected.add(label);
      if (q.own || !n.isConnected || (valueOf(q) && !wrongCountry) || (q.kind === 'text' && hiddenTrap(n))) continue;
      if (q.kind === 'file') {
        const about = `${label} ${n.name} ${n.id} ${n.closest('[class*="resume" i], [data-qa*="resume" i]') ? 'resume' : ''}`;
        if (!resume || /cover/i.test(about) || !/resume|résumé|\bcv\b/i.test(about)) continue;
        const bytes = Uint8Array.from(atob(resume.data), (c) => c.charCodeAt(0)), dt = new DataTransfer();
        dt.items.add(new File([bytes], resume.name, { type: resume.type }));
        n.files = dt.files;
        n.dataset.jobDraft = resume.name; // some sites clear the input once they have read it
        n.dispatchEvent(new Event('input', { bubbles: true }));
        n.dispatchEvent(new Event('change', { bubbles: true }));
        filled++;
        await sleep(300);
        continue;
      }
      if (/cover letter/i.test(label) && n instanceof HTMLTextAreaElement) { if (letter) { setValue(n, letter); filled++; } continue; }
      if (q.kind === 'checkbox' || isPrivate(label)) continue;
      const want = answerFor(label, n, me) || (answers || {})[label.toLowerCase()];
      if (!want) continue;
      if (q.kind === 'radio') {
        const r = q.all.find((x) => same(labelOf(x), want) || same(x.value, want));
        if (r) { r.click(); filled++; }
      } else if (q.kind === 'select') {
        const o = [...n.options].find((x) => x.value && same(x.textContent, want));
        if (o) { setValue(n, o.value); filled++; }
      } else if (q.kind === 'menu') { if (await wd().choose(n, (list) => list.findIndex((t) => same(t, want) || (want === 'Mobile' && /mobile|cell/i.test(t))))) filled++; }
      else if (q.kind === 'combo') { if (await pick(n, want)) filled++; }
      else { setValue(n, want); filled++; }
    }
    return { filled, ...check() };
  }

  const BAD_BUTTON = /search|subscribe|sign ?in|log ?in|sign ?up|newsletter|upload|attach|add another|linkedin|indeed/i;
  function submitButton() {
    if (wd()) return wd().submitButton();
    const form = document.querySelector('input[type="file"], input[type="email"]')?.closest('form');
    const all = [...document.querySelectorAll('button, input[type="submit"], [role="button"]')].filter((b) => visible(b) && !b.closest('#job-draft-bar'));
    const text = (b) => clean(b.textContent || b.value || b.getAttribute('aria-label'));
    return all.find((b) => /^(?:submit(?: (?:my |your )?application| now)?|send (?:my )?application|apply(?: now)?|submit & apply)$/i.test(text(b)) && (b.type === 'submit' || /submit|send/i.test(text(b))))
      || all.find((b) => form && form.contains(b) && b.type === 'submit' && !BAD_BUTTON.test(text(b)) && !/next|continue/i.test(text(b))) || null;
  }
  const nameOf = (q) => (q.where ? `${q.where}: ${q.label}` : q.label).slice(0, 120);
  function check(allow) {
    if (!okHere(allow)) return { fields: 0, missing: [], canSubmit: false, done: false };
    const qs = questions(), empty = qs.filter((q) => q.required && !valueOf(q));
    return { fields: qs.length, missing: empty.map((q) => nameOf(q)), canSubmit: !!submitButton() && (!!wd() || qs.length > 1), done: confirmed() };
  }
  // Answers the person gave by hand, kept for the next form
  function learn(me) {
    const out = {};
    for (const q of questions()) {
      const v = valueOf(q), l = q.label.toLowerCase();
      if (!v || v.length > 80 || l.length < 6 || !/^(?:text|radio|select|combo|menu)$/.test(q.kind) || q.n instanceof HTMLTextAreaElement || q.own || isPrivate(l) || ONE_OFF.test(l) || answerFor(q.label, q.n, me)) continue;
      out[l] = v;
    }
    return out;
  }
  function jump(label) {
    const q = questions().find((x) => x.required && !valueOf(x) && (!label || nameOf(x) === label));
    if (!q) return false;
    (q.n.closest('fieldset, label, div') || q.n).scrollIntoView({ block: 'center', behavior: 'smooth' });
    q.n.focus({ preventScroll: true });
    return true;
  }
  function submit() { const b = submitButton(); if (!b) return false; b.click(); return true; }
  function confirmed() {
    const said = /thank(?:s| you) for (?:applying|your (?:application|interest in applying)|submitting)|application (?:has been |was |is )?(?:successfully )?(?:submitted|received)|(?:we(?:'|’)ve|we have) received your application|successfully (?:submitted|applied)/i;
    return (said.test(document.body.innerText) || /\/(?:confirmation|thanks|thank-you)(?:\/|$)/.test(location.pathname)) && !submitButton();
  }

  // ---- Approval bar, top page only ----
  let bar, watching, at = null;
  // Keeps the popup where the person dragged it, inside the window
  function place(box) {
    if (!at) return;
    const r = box.getBoundingClientRect(), x = Math.max(8, Math.min(at.x, innerWidth - r.width - 8)), y = Math.max(8, Math.min(at.y, innerHeight - r.height - 8));
    Object.assign(box.style, { left: `${x}px`, top: `${y}px`, bottom: 'auto', transform: 'none' });
  }
  function draggable(box, moved) {
    box.addEventListener('pointerdown', (e) => {
      if (e.button || e.target.closest('button')) return;
      const r = box.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
      box.setPointerCapture(e.pointerId); box.classList.add('moving'); e.preventDefault();
      const move = (v) => { at = { x: v.clientX - dx, y: v.clientY - dy }; place(box); };
      const end = () => { box.removeEventListener('pointermove', move); box.classList.remove('moving'); if (at) { const n = box.getBoundingClientRect(); at = { x: n.left, y: n.top }; moved(at); } };
      box.addEventListener('pointermove', move);
      box.addEventListener('pointerup', end, { once: true }); box.addEventListener('pointercancel', end, { once: true });
    });
  }
  addEventListener('resize', () => { const box = bar && bar.shadow.querySelector('section'); if (box) place(box); });
  // Workday swaps its steps without loading a page, so each new step has to be noticed here
  function watch(appId) {
    if (watching || !wd()) return;
    let last = wd().step(), next = '';
    watching = setInterval(() => {
      const now = wd() ? wd().step() : '';
      if (now && now !== last && now === next) { last = now; showBar({ appId, state: 'filling' }); try { chrome.runtime.sendMessage({ type: 'step', appId }); } catch { clearInterval(watching); } }
      next = now;
    }, 700);
  }
  function showBar(s) {
    watch(s.appId);
    at ||= s.at || null;
    if (!bar || !bar.host.isConnected) {
      const host = document.createElement('div');
      host.id = 'job-draft-bar';
      const shadow = host.attachShadow({ mode: 'closed' }); // the page can't reach the button
      document.documentElement.append(host);
      bar = { host, shadow };
    }
    const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
    const send = (type, extra) => chrome.runtime.sendMessage({ type, appId: s.appId, ...extra });
    // Only a real click by the person counts
    const button = (text, cls, act) => { const b = el('button', { textContent: text, className: cls }); b.addEventListener('click', (e) => { if (e.isTrusted) { b.disabled = true; act(); } }); return b; };
    const css = el('style', { textContent: `:host{all:initial}section{position:fixed;z-index:2147483647;left:50%;bottom:16px;transform:translateX(-50%);width:min(680px,calc(100vw - 24px));box-sizing:border-box;padding:14px 16px;border-radius:12px;background:#124430;border-top:5px solid #ff5c86;color:#f2f7f4;font:14px/1.45 system-ui,sans-serif;box-shadow:0 8px 30px #0006}h2{font-size:16px;margin:0 0 2px;font-weight:800;letter-spacing:.04em;text-transform:uppercase}p{margin:0;color:#c4d3cb}.warn{color:#ffc2d1}ul{margin:8px 0 0;padding:0;list-style:none;display:flex;flex-wrap:wrap;gap:6px;max-height:96px;overflow:auto}li button{background:#1f5c42;color:#f2f7f4;border:0;border-radius:6px;padding:5px 9px;font:inherit;font-size:13px;text-align:left}div{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.go,.alt{font:inherit;font-weight:600;border-radius:8px;padding:9px 14px;border:1px solid #7fd0aa}.go{background:#ff5c86;border-color:#ff5c86;color:#2b0511}.alt{background:none;color:#cfeadd}section{cursor:grab;user-select:none;touch-action:none}section.moving{cursor:grabbing}.grip{display:block;width:44px;height:5px;margin:-4px auto 9px;border-radius:3px;background:#7fd0aa}button{cursor:pointer}button:disabled{opacity:.55;cursor:default}button:focus-visible{outline:2px solid #fff;outline-offset:2px}` });
    const kids = [];
    if (s.state === 'filling') kids.push(el('h2', { textContent: 'Filling in this page…' }), el('p', { textContent: 'This can take up to a minute. Please don’t press anything on the page yet.' }));
    else if (s.state === 'submitted') kids.push(el('h2', { textContent: 'Application submitted' }), el('p', { textContent: 'The site confirmed it. It is marked as submitted in your list.' }));
    else if (s.state === 'sent') kids.push(el('h2', { textContent: 'Submit pressed' }), el('p', { textContent: 'The site has not confirmed it yet. If it shows an error or a “not a robot” check, finish that here.' }),
      el('div', {}, button('It went through', 'go', () => send('markSubmitted')), button('Back to the draft', 'alt', () => send('refill'))));
    else {
      const m = s.missing || [];
      kids.push(el('h2', { textContent: !s.fields && !s.canSubmit ? 'No form on this page yet' : m.length ? `Draft ready, ${m.length} required ${m.length === 1 ? 'answer needs' : 'answers need'} you` : s.canSubmit ? 'Draft ready for your approval' : 'This page is ready to check' }),
        el('p', { textContent: !s.fields && !s.canSubmit ? 'Open the site’s application form (sign in if it asks), then press Fill this page.' : s.canSubmit ? 'Check the answers above. Nothing is sent until you approve.' : 'Check the answers, then use the site’s own button to go to the next page.' }));
      if (s.warning) kids.push(el('p', { className: 'warn', textContent: s.warning }));
      if (m.length) kids.push(el('ul', {}, ...m.slice(0, 12).map((t) => { const b = el('button', { textContent: t }); b.addEventListener('click', () => send('jump', { label: t })); return el('li', {}, b); })));
      const row = el('div');
      if (s.canSubmit) row.append(button('Approve and submit', 'go', () => send('approve')));
      row.append(button('Fill this page', 'alt', () => send('refill')));
      const hide = el('button', { textContent: 'Hide', className: 'alt' }); hide.addEventListener('click', () => { bar.host.remove(); }); row.append(hide);
      kids.push(row);
    }
    const box = el('section', { role: 'region', ariaLabel: 'Job application draft', ariaLive: 'polite' }, el('span', { className: 'grip', title: 'Drag to move' }), ...kids);
    bar.shadow.replaceChildren(css, box);
    place(box); draggable(box, (p) => send('barAt', p));
  }

  globalThis.JobApply = { tools: { clean, visible, sleep, labelOf, setValue, isRequired, plainQuestions, same, isCountry, countryOf, US, corrected }, fill, check, learn, jump, submit, confirmed, showBar };
})();
