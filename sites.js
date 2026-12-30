// Reads openings from company careers sites that aren't on Greenhouse, Lever, Ashby or Workday.
// Each system has: match(url) -> site or null, list(site, web, days) -> jobs, and detail(job, web) when lists leave the text out.
// web = { json(url), text(url) }. No DOM or chrome.* use, so it runs in tests too.
(function (root) {
  const M = root.JobMatch, DAY = 864e5, E = encodeURIComponent;
  const noon = (d) => Date.parse(`${d}T12:00:00`) || 0; // date only: keep it on the same day everywhere
  const day = (s) => { const t = Date.parse(s || ''); return Number.isFinite(t) ? t : 0; };
  const recent = (days, by = (j) => j.posted || j.created) => (j) => Date.now() - (by(j) || 0) < (days + 1) * DAY;
  // Newest first: stop at the first page with nothing recent
  async function pages(max, days, read) {
    const out = [], fresh = recent(days), newish = recent(days, (j) => j.edited || j.posted || j.created);
    for (let i = 0; i < max; i++) {
      let got;
      try { got = await read(i); } catch (e) { if (i) break; throw e; } // keep the pages that did arrive
      const { jobs, last } = got;
      out.push(...jobs.filter(fresh));
      if (last || !jobs.length || !jobs.some(newish)) break;
    }
    return out;
  }
  // Apple puts the page's data in a script, as JSON inside a JSON string
  const appleData = (html) => { const m = html.match(/__staticRouterHydrationData\s*=\s*JSON\.parse\("([\s\S]*?)"\);/); if (!m) throw new Error('page changed'); return JSON.parse(JSON.parse(`"${m[1]}"`)).loaderData; };
  const googleData = (html) => { const m = html.match(/AF_initDataCallback\(\{key: 'ds:1'[\s\S]*?data:([\s\S]*?), sideChannel/); if (!m) throw new Error('page changed'); return JSON.parse(m[1]); };

  // Eightfold sites answer "try again later" when asked too quickly, so ask one at a time and unhurriedly
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let line = Promise.resolve();
  const gently = (web, url) => {
    const ask = async (tries) => { try { return await web.json(url); } catch (e) { if (tries && /429/.test(e.message)) { await sleep((web.gap ?? 2000) * 6); return ask(tries - 1); } throw e; } };
    const turn = line.then(() => ask(2));
    line = turn.catch(() => {}).then(() => sleep(web.gap ?? 2000));
    return turn;
  };

  const SYSTEMS = {
    amazon: {
      match: (u) => /(^|\.)amazon\.jobs$/.test(u.hostname) && {},
      async list(s, web, days) {
        const all = [];
        for (const q of ['software', 'hardware engineer', 'embedded']) {
          all.push(...await pages(5, days, async (i) => {
            const d = await web.json(`https://www.amazon.jobs/en/search.json?normalized_country_code%5B%5D=USA&result_limit=100&sort=recent&offset=${i * 100}&base_query=${E(q)}`);
            return { last: (d.jobs || []).length < 100, jobs: (d.jobs || []).map((j) => ({ title: j.title, url: `https://www.amazon.jobs${j.job_path}`, locations: [j.normalized_location || j.location].filter(Boolean), posted: noon(new Date(`${j.posted_date} 12:00`).toLocaleDateString('en-CA')),
              description: M.plain(`${j.description}<br/>Basic qualifications<br/>${j.basic_qualifications}<br/>Preferred qualifications<br/>${j.preferred_qualifications}`) })) };
          }));
        }
        return [...new Map(all.map((j) => [j.url, j])).values()];
      },
    },
    google: {
      match: (u) => /^(www\.google|careers\.google)\.com$/.test(u.hostname) && /careers|^\/$/.test(u.pathname) && {},
      list: (s, web, days) => pages(10, days, async (i) => {
        const [rows, , total, size] = googleData(await web.text(`https://www.google.com/about/careers/applications/jobs/results/?location=United%20States&target_level=EARLY&sort_by=date&page=${i + 1}`));
        // Sorted by last edit, so the first-published time can be older than its neighbours'
        return { last: (i + 1) * size >= total, jobs: (rows || []).map((j) => ({ title: j[1], url: `https://www.google.com/about/careers/applications/jobs/results/${j[0]}`, locations: (j[9] || []).map((l) => l[0]), created: ((j[12] || [])[0] || 0) * 1000, edited: ((j[14] || [])[0] || 0) * 1000,
          description: M.plain([j[10], j[3], j[4]].map((x) => (x || [])[1] || '').join('<br>')) })) };
      }),
    },
    apple: {
      match: (u) => u.hostname === 'jobs.apple.com' && {},
      list: (s, web, days) => pages(15, days, async (i) => {
        const d = appleData(await web.text(`https://jobs.apple.com/en-us/search?location=united-states-USA&sort=newest&search=engineer&page=${i + 1}`)).search;
        return { last: (i + 1) * 20 >= d.totalRecords, jobs: (d.searchResults || []).map((j) => ({ title: j.postingTitle, url: `https://jobs.apple.com/en-us/details/${j.positionId}`, api: `https://jobs.apple.com/en-us/details/${j.positionId}`,
          locations: [...(j.locations || []).map((l) => [l.city || l.name, l.stateProvince, l.countryName].filter(Boolean).join(', ')), j.homeOffice && 'Remote'].filter(Boolean), posted: day(j.postDateInGMT) })) };
      }),
      async detail(j, web) {
        const d = appleData(await web.text(j.api)).jobDetails.jobsData;
        return { description: M.plain([d.jobSummary, d.description, 'Minimum qualifications', d.minimumQualifications, 'Preferred qualifications', d.preferredQualifications].filter(Boolean).join('\n')) };
      },
    },
    // Eightfold: Microsoft, Qualcomm and others. ?domain= names the company inside it.
    eightfold: {
      match: (u) => (/\.eightfold\.ai$/.test(u.hostname) || u.hostname === 'apply.careers.microsoft.com') && { host: u.hostname, domain: u.searchParams.get('domain') || (u.hostname === 'apply.careers.microsoft.com' ? 'microsoft.com' : `${u.hostname.split('.')[0]}.com`) },
      list: (s, web, days) => pages(12, days, async (i) => {
        const d = (await gently(web, `https://${s.host}/api/pcsx/search?domain=${E(s.domain)}&query=engineer&location=United%20States&start=${i * 10}&sort_by=timestamp`)).data;
        return { last: (i + 1) * 10 >= d.count, jobs: (d.positions || []).map((j) => ({ title: j.name, url: `https://${s.host}${j.positionUrl}`, api: `https://${s.host}/api/pcsx/position_details?position_id=${j.id}&domain=${E(s.domain)}&hl=en`,
          locations: [...(j.standardizedLocations && j.standardizedLocations.length ? j.standardizedLocations : j.locations || []), j.workLocationOption === 'remote' && 'Remote'].filter(Boolean), posted: (j.postedTs || 0) * 1000 })) };
      }),
      detail: async (j, web) => ({ description: M.plain((await gently(web, j.api)).data.jobDescription) }),
    },
    oracle: {
      match: (u) => { const m = /\.oraclecloud\.com$/.test(u.hostname) && u.pathname.match(/\/sites\/([^/]+)/); return m && { host: u.hostname, site: m[1] }; },
      list: (s, web, days) => pages(12, days, async (i) => {
        const d = ((await web.json(`https://${s.host}/hcmRestApi/resources/latest/recruitingCEJobRequisitions?onlyData=true&expand=requisitionList.secondaryLocations&finder=findReqs;siteNumber=${E(s.site)},limit=50,offset=${i * 50},sortBy=POSTING_DATES_DESC`)).items || [])[0] || {};
        return { last: (i + 1) * 50 >= d.TotalJobsCount, jobs: (d.requisitionList || []).map((j) => ({ title: j.Title, url: `https://${s.host}/hcmUI/CandidateExperience/en/sites/${s.site}/job/${j.Id}`, api: `https://${s.host}/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=ById;Id=%22${E(j.Id)}%22,siteNumber=${E(s.site)}`,
          locations: [j.PrimaryLocation, ...(j.secondaryLocations || []).map((l) => l.Name), /remote/i.test(j.WorkplaceType || '') && 'Remote'].filter(Boolean), posted: noon(j.PostedDate) })) };
      }),
      async detail(j, web) { const d = (await web.json(j.api)).items[0]; return { description: M.plain([d.ExternalDescriptionStr, d.ExternalResponsibilitiesStr, d.ExternalQualificationsStr].filter(Boolean).join('<br>')) }; },
    },
    smartrecruiters: {
      match: (u) => { const org = /^(?:jobs|careers)\.smartrecruiters\.com$/.test(u.hostname) && u.pathname.split('/').filter(Boolean)[0]; return org && { org: decodeURIComponent(org) }; },
      list: (s, web, days) => pages(10, days, async (i) => {
        const d = await web.json(`https://api.smartrecruiters.com/v1/companies/${E(s.org)}/postings?limit=100&offset=${i * 100}&country=us`);
        return { last: (i + 1) * 100 >= d.totalFound, jobs: (d.content || []).map((j) => ({ title: j.name, url: `https://jobs.smartrecruiters.com/${E(s.org)}/${j.id}`, api: `https://api.smartrecruiters.com/v1/companies/${E(s.org)}/postings/${j.id}`,
          locations: [j.location && (j.location.fullLocation || [j.location.city, j.location.region].filter(Boolean).join(', ')), j.location && j.location.remote && 'Remote'].filter(Boolean), posted: day(j.releasedDate) })) };
      }),
      async detail(j, web) { const s = ((await web.json(j.api)).jobAd || {}).sections || {}; return { description: M.plain(['jobDescription', 'qualifications', 'additionalInformation'].map((k) => (s[k] || {}).text || '').join('<br>')) }; },
    },
    // iCIMS careers sites on a company's own address: AMD, Garmin, Keysight and others
    icims: {
      match: (u) => (/\.jibeapply\.com$/.test(u.hostname) || root.JobSites.ICIMS.includes(u.hostname)) && { host: u.hostname },
      list: (s, web, days) => pages(10, days, async (i) => {
        const d = await web.json(`https://${s.host}/api/jobs?page=${i + 1}&limit=100&sortBy=posted_date&descending=true&internal=false`);
        return { last: (i + 1) * 100 >= d.totalCount, jobs: (d.jobs || []).map(({ data: j }) => ({ title: j.title, url: `https://${s.host}/jobs/${E(j.slug)}?lang=en-us`, locations: [j.full_location || [j.city, j.state, j.country].filter(Boolean).join(', ') || j.location_name].filter(Boolean), posted: day(j.posted_date), description: M.plain(`${j.description || ''}<br>${j.qualifications || ''}`) })) };
      }),
    },
  };

  const ICIMS = ['careers.amd.com', 'careers.garmin.com', 'jobs.keysight.com', 'careers.jhuapl.edu', 'careers.rivian.com', 'careers.docusign.com', 'careers.pnnl.gov', 'careers.viasat.com', 'careers.noblis.org', 'careers.na.panasonic.com', 'careers.arcfield.com', 'careers.gov2x.com', 'careers.lutron.com', 'careers.spiritaero.com'];
  function siteFrom(link) {
    let u; try { u = new URL(/^https?:/.test(link) ? link : `https://${link}`); } catch { return null; }
    for (const [sys, s] of Object.entries(SYSTEMS)) { const got = s.match(u); if (got) return { sys, ...got }; }
    return null;
  }
  async function list(site, web, days) {
    const jobs = await SYSTEMS[site.sys].list(site, web, days);
    return jobs.filter((j) => j.title && j.url).map((j) => ({ ...j, company: site.name || site.org || site.host || site.sys, sys: site.sys }));
  }
  const detail = async (j, web) => (SYSTEMS[j.sys] && SYSTEMS[j.sys].detail ? SYSTEMS[j.sys].detail(j, web) : null);

  root.JobSites = { ICIMS, SYSTEMS, siteFrom, list, detail };
})(typeof globalThis !== 'undefined' ? globalThis : this);
