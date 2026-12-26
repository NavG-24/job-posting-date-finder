// Pure logic: turns what a career page sends into dated evidence. No DOM or chrome.* use, so it runs in tests too.
(function (root) {
  const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

  // kind: "posted"  = the site says this is when the job went live
  //       "created" = when the posting record was made (it can go live later)
  //       "updated" = last edit; never presented as the posting date
  // rank: lower is more trustworthy among dates of the same kind
  const ev = (kind, value, source, rank, note) => {
    const d = parseDate(value);
    return d && { kind, ...d, source, rank, note: note || '' };
  };

  // Returns {time, dateOnly}. Date-only values become local midnight, so the day never shifts by time zone.
  function parseDate(v) {
    if (v == null || v === '') return null;
    let time, dateOnly = false;
    if (typeof v === 'number' || /^\d{10}(\d{3})?$/.test(v)) {
      const n = Number(v);
      time = n < 1e11 ? n * 1000 : n;
    } else {
      const s = String(v).trim();
      const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:T00:00(?::00(?:\.0+)?)?(?:Z|[+-]00:?00)?)?$/);
      if (m) {
        dateOnly = true;
        time = new Date(+m[1], m[2] - 1, +m[3]).getTime();
      } else {
        // "2026-12-15 10:26:39 UTC" is not ISO; normalise it
        time = Date.parse(s.replace(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d) UTC$/, '$1T$2Z'));
        dateOnly = !/\d:\d\d/.test(s);
      }
    }
    // Reject junk and future dates (a day of slack covers time zones)
    if (!Number.isFinite(time) || time < Date.UTC(2000, 0, 1) || time > Date.now() + 864e5) return null;
    return { time, dateOnly };
  }

  const uniq = (a) => [...new Set(a.filter(Boolean))];
  const norm = (s) => String(s || '').toLowerCase().replace(/&amp;/g, '&').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  // Which hiring systems could hold this job, and where to ask
  function detect(pageUrl, html, links) {
    const u = new URL(pageUrl);
    const text = [pageUrl, ...(links || []), html || ''].join('\n');
    const out = [];
    const all = (re) => uniq([...text.matchAll(re)].map((m) => decodeURIComponent(m[1])));
    const seg = u.pathname.split('/').filter(Boolean);
    let m;

    // Greenhouse: own pages, or embedded in a company site through ?gh_jid=
    m = /(^|\.)greenhouse\.io$/.test(u.hostname) && u.pathname.match(/^\/([^/]+)\/jobs\/(\d+)/);
    const ghId = (m && m[2]) || u.searchParams.get('gh_jid') || (/greenhouse\.io$/.test(u.hostname) && u.searchParams.get('token'));
    if (ghId && /^\d+$/.test(ghId)) {
      const boards = uniq([
        m && m[1], u.searchParams.get('for'),
        ...all(/greenhouse\.io\/embed\/[a-z_/]+\?(?:[^"'\s]*?(?:&amp;|&))?for=([\w-]+)/g),
        ...all(/boards-api\.greenhouse\.io\/v1\/boards\/([\w-]+)/g),
        ...all(/(?:job-)?boards\.greenhouse\.io\/(?!embed\b)([\w-]+)/g),
        // Last resort: company sites usually use their own name as the board name
        u.hostname.split('.').slice(-2)[0],
      ]).slice(0, 4);
      out.push({ ats: 'greenhouse', id: ghId, boards });
    }

    m = u.hostname.match(/^jobs\.(eu\.)?lever\.co$/) && u.pathname.match(new RegExp(`^/([^/]+)/(${UUID})`, 'i'));
    if (m) out.push({ ats: 'lever', eu: u.hostname.includes('.eu.'), org: m[1], id: m[2] });

    m = u.hostname === 'jobs.ashbyhq.com' && u.pathname.match(new RegExp(`^/([^/]+)/(${UUID})`, 'i'));
    if (m) out.push({ ats: 'ashby', orgs: [decodeURIComponent(m[1])], id: m[2] });
    else if (u.searchParams.get('ashby_jid')) {
      const orgs = all(/jobs\.ashbyhq\.com\/([^/"'\s?&\\]+)/g).slice(0, 3);
      if (orgs.length) out.push({ ats: 'ashby', orgs, id: u.searchParams.get('ashby_jid') });
    }

    m = /^(jobs|careers)\.smartrecruiters\.com$/.test(u.hostname) && u.pathname.match(/^\/([^/]+)\/(\d{6,})/);
    if (m) out.push({ ats: 'smartrecruiters', org: m[1], id: m[2] });

    m = u.hostname === 'apply.workable.com' && u.pathname.match(/^\/([^/]+)\/j\/([A-Z0-9]+)/i);
    if (m) out.push({ ats: 'workable', org: m[1], id: m[2].toUpperCase() });

    m = u.hostname.match(/^([\w-]+)\.wd\d+\.myworkdayjobs\.com$/);
    if (m) {
      const parts = /^[a-z]{2}-[A-Z]{2}$/.test(seg[0]) ? seg.slice(1) : seg;
      const at = parts.findIndex((p) => p === 'job' || p === 'details');
      if (at === 1 && parts[2]) out.push({ ats: 'workday', path: `/wday/cxs/${m[1]}/${parts[0]}/job/${parts.slice(2).filter((p) => p !== 'apply').join('/')}` });
    }

    m = /\.oraclecloud\.com$/.test(u.hostname) && u.pathname.match(/\/sites\/([^/]+)\/(?:.*\/)?job\/(\d+)/);
    if (m) out.push({ ats: 'oracle', path: `/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=ById;Id=%22${m[2]}%22,siteNumber=${m[1]}` });

    m = /\.recruitee\.com$/.test(u.hostname) && u.pathname.match(/\/o\/([^/]+)/);
    if (m) out.push({ ats: 'recruitee', path: '/api/offers/', slug: decodeURIComponent(m[1]) });
    return out;
  }

  // api(url) runs from the extension; page(path) runs inside the page, same origin.
  async function askSystem(t, api, page) {
    const E = encodeURIComponent;
    switch (t.ats) {
      case 'greenhouse':
        for (const b of t.boards) {
          const j = await api(`https://boards-api.greenhouse.io/v1/boards/${E(b)}/jobs/${t.id}`);
          if (j && String(j.id) === t.id) return { title: j.title, evidence: [
            ev('posted', j.first_published, 'Greenhouse, first published', 1),
            ev('updated', j.updated_at, 'Greenhouse, last edited', 1)] };
        }
        return null;
      case 'lever': {
        const j = await api(`https://api.${t.eu ? 'eu.' : ''}lever.co/v0/postings/${E(t.org)}/${t.id}`);
        return j && { title: j.text, evidence: [ev('created', j.createdAt, 'Lever, posting created', 1,
          'Lever only shares when the posting was created. It may have gone live a little later.')] };
      }
      case 'ashby':
        for (const o of t.orgs) {
          const j = await api(`https://api.ashbyhq.com/posting-api/job-board/${E(o)}`);
          const job = j && (j.jobs || []).find((x) => x.id === t.id);
          if (job) return { title: job.title, evidence: [ev('posted', job.publishedAt, 'Ashby, published', 1)] };
        }
        return null;
      case 'smartrecruiters': {
        const j = await api(`https://api.smartrecruiters.com/v1/companies/${E(t.org)}/postings/${t.id}`);
        return j && { title: j.name, evidence: [ev('posted', j.releasedDate, 'SmartRecruiters, released', 1,
          'If the company took the job down and released it again, this may be the newer date.')] };
      }
      case 'workable': {
        const j = await api(`https://apply.workable.com/api/v1/widget/accounts/${E(t.org)}`);
        const job = j && (j.jobs || []).find((x) => x.shortcode === t.id);
        return job && { title: job.title, evidence: [
          ev('posted', job.published_on, 'Workable, published', 1), ev('created', job.created_at, 'Workable, created', 2)] };
      }
      case 'workday': {
        const i = ((await page(t.path)) || {}).jobPostingInfo;
        return i && { title: i.title, evidence: [ev('posted', i.startDate, 'Workday, posting start date', 1,
          'Workday can give a reposted job a new date, so the job may have been open before this.')] };
      }
      case 'oracle': {
        const i = (((await page(t.path)) || {}).items || [])[0];
        return i && { title: i.Title, evidence: [ev('posted', i.ExternalPostedStartDate, 'Oracle, posting start date', 1)] };
      }
      case 'recruitee': {
        const j = await page(t.path);
        const job = j && (j.offers || []).find((x) => x.slug === t.slug);
        return job && { title: job.title, evidence: [
          ev('posted', job.published_at, 'Recruitee, published', 1),
          ev('created', job.created_at, 'Recruitee, created', 2),
          ev('updated', job.updated_at, 'Recruitee, last edited', 1)] };
      }
    }
    return null;
  }

  const scripts = (html) => [...String(html || '').matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].map((m) => ({ attrs: m[1], body: m[2] }));
  const tryJson = (s) => { try { return JSON.parse(s); } catch { return undefined; } };
  function walk(v, fn, depth = 0) {
    if (!v || typeof v !== 'object' || depth > 40) return;
    if (!Array.isArray(v)) fn(v);
    for (const k of Object.keys(v)) walk(v[k], fn, depth + 1);
  }

  // Ids in the address that tell this job apart from its neighbours
  const jobIds = (pageUrl) => {
    const u = new URL(pageUrl);
    return uniq([...(u.pathname + ' ' + u.search).matchAll(new RegExp(`${UUID}|[A-Z]{1,4}-?\\d{4,}|\\d{5,}`, 'gi'))].map((m) => m[0].toLowerCase()));
  };

  function matchesJob(job, ids, titles) {
    const own = Object.entries(job).filter(([, v]) => typeof v === 'string' || typeof v === 'number')
      .map(([k, v]) => [k, String(v).toLowerCase()]);
    const ident = job.identifier && typeof job.identifier === 'object' ? String(job.identifier.value || '').toLowerCase() : '';
    if (ids.some((id) => ident === id || own.some(([k, v]) => v === id || (/url|link|path|slug|^@id$/i.test(k) && v.includes(id))))) return true;
    const t = norm(job.title || job.name || job.jobTitle || job.text);
    return !!t && titles.some((x) => x === t);
  }

  const POSTED = /^(date_?posted|posted_?(date|at|on)|posting_?(date|start_?date)|job_?posted_?date|publish(ed)?_?(date|at|on)|date_?published|first_?published(_?at)?|released_?date|external_?posted_?start_?date|go_?live_?date)$/i;
  const CREATED = /^(created_?(at|on|date)|date_?created|creation_?date|t_create)$/i;
  const UPDATED = /^(updated_?(at|on|date)|date_?(modified|updated)|modified_?(at|on|date)|last_?(modified|updated)(_?(at|on|date))?|t_update)$/i;

  // Everything readable from one copy of the page
  function readHtml(html, pageUrl, titles) {
    const ids = jobIds(pageUrl);
    const wanted = uniq((titles || []).map(norm));
    const evidence = [];
    let title = '', listing = false;
    const all = scripts(html);

    const postings = [];
    for (const s of all) {
      if (!/ld\+json/i.test(s.attrs)) continue;
      // Some sites leave raw line breaks inside strings, which strict JSON rejects
      const j = tryJson(s.body) ?? tryJson(s.body.replace(/[\u0000-\u001f]+/g, ' '));
      walk(j, (o) => { if ([].concat(o['@type'] || []).some((x) => /(^|\/)JobPosting$/.test(x))) postings.push(o); });
    }
    const hit = postings.filter((p) => matchesJob(p, ids, wanted));
    const chosen = postings.length === 1 ? postings : hit.length && new Set(hit.map((p) => p.datePosted)).size === 1 ? hit : [];
    if (postings.length > 1 && !chosen.length) listing = true;
    if (chosen.length) {
      title = chosen[0].title || '';
      evidence.push(ev('posted', chosen[0].datePosted, 'Hidden data for Google Jobs', 2),
        ev('updated', chosen[0].dateModified, 'Hidden data for Google Jobs, last edited', 2));
    }

    for (const m of String(html || '').matchAll(/<[^>]*\bitemprop=["']datePosted["'][^>]*>([^<]*)/gi)) {
      const v = (m[0].match(/\b(?:content|datetime)=["']([^"']+)/i) || [])[1] || m[1];
      if (!listing) evidence.push(ev('posted', v.trim(), 'Hidden tag in the page', 2));
    }

    // Data the page loaded for its own use. Only trust objects that are clearly about this job.
    for (const s of all) {
      if (/ld\+json/i.test(s.attrs) || s.body.length > 8e6) continue;
      const body = s.body.trim();
      const j = tryJson(body) ?? tryJson((body.match(/^(?:window|self|var|let|const)[^=]{0,80}=\s*(\{[\s\S]*\})\s*;?$/) || [])[1]);
      walk(j, (o) => {
        const keys = Object.keys(o).filter((k) => POSTED.test(k) || CREATED.test(k) || UPDATED.test(k));
        if (!keys.length || !matchesJob(o, ids, wanted)) return;
        for (const k of keys) {
          const kind = POSTED.test(k) ? 'posted' : CREATED.test(k) ? 'created' : 'updated';
          evidence.push(ev(kind, o[k], `Page data ("${k}")`, 3));
        }
      });
    }
    return { title, listing, evidence: evidence.filter(Boolean) };
  }

  const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();

  // Picks the headline. An "updated" date is never the answer.
  function decide(evidence) {
    const list = [];
    for (const e of evidence.filter(Boolean).sort((a, b) => a.rank - b.rank)) {
      if (!list.some((x) => x.kind === e.kind && sameDay(x.time, e.time))) list.push(e);
    }
    const posted = list.filter((e) => e.kind === 'posted');
    const best = posted[0] || list.find((e) => e.kind === 'created') || null;
    const notes = [];
    if (best) {
      if (best.note) notes.push(best.note);
      // Lever's page copies its creation date into "datePosted", so the creation caveat still applies
      const made = list.find((e) => e.kind === 'created' && e.note && e !== best && sameDay(e.time, best.time));
      if (made) notes.push(made.note);
      const DAY = 864e5;
      const other = posted.find((e) => e !== best && Math.abs(e.time - best.time) > 2 * DAY);
      if (other) notes.push(other.time > best.time
        ? 'The site also gives a later posting date, so this job looks reposted or refreshed.'
        : 'The site also gives an earlier posting date, so this job may be older than it looks.');
      if (best.kind === 'created' && best.rank > 1) notes.push('This is when the posting was created. It may have gone live later.');
      if (best.rank > 1 && best.kind === 'posted' && sameDay(best.time, Date.now())) notes.push('Some sites stamp today\u2019s date on every job. Check again tomorrow: if it moves, ignore it.');
    }
    return { best, others: list.filter((e) => e !== best), notes };
  }

  // page: {url, html, freshHtml, titles, links}
  async function find(page, api, inPage) {
    const parts = [];
    for (const t of detect(page.url, page.html, page.links)) {
      try { parts.push(await askSystem(t, api, inPage)); } catch { /* one source failing must not hide the others */ }
    }
    // The freshly fetched copy belongs to this address for certain; a single-page app's live copy may hold an earlier job
    const fresh = readHtml(page.freshHtml, page.url, page.titles);
    const live = readHtml(page.html, page.url, page.titles);
    parts.push(fresh, fresh.evidence.some((e) => e.kind === 'posted') ? null : live);
    const got = parts.filter(Boolean);
    const result = decide(got.flatMap((p) => p.evidence));
    return { ...result, title: (got.find((p) => p.title) || {}).title || '', listing: !result.best && (fresh.listing || live.listing) };
  }

  root.JobDate = { find, detect, readHtml, decide, parseDate };
})(typeof globalThis !== 'undefined' ? globalThis : this);
