const test = require('node:test'), assert = require('node:assert');
require('../match.js'); require('../sites.js');
const S = globalThis.JobSites, iso = (days) => new Date(Date.now() - days * 864e5).toISOString();
const run = (link, pages) => { const asked = []; const next = async (u) => { asked.push(u); return pages[Math.min(asked.length, pages.length) - 1]; }; return S.list({ ...S.siteFrom(link), name: 'Acme' }, { json: next, text: next, gap: 1 }, 7).then((jobs) => ({ jobs, asked })); };

test('reads each system into the same shape and drops old jobs', async () => {
  let r = await run('https://x.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1', [{ items: [{ TotalJobsCount: 2, requisitionList: [{ Id: '7', Title: 'FPGA Engineer', PostedDate: iso(1).slice(0, 10), PrimaryLocation: 'Dallas, TX, United States', secondaryLocations: [] }, { Id: '8', Title: 'Old', PostedDate: '2026-01-01' }] }] }]);
  assert.deepEqual(r.jobs.map((j) => [j.title, j.company, j.locations[0]]), [['FPGA Engineer', 'Acme', 'Dallas, TX, United States']]);
  assert.match(r.jobs[0].url, /sites\/CX_1\/job\/7$/);
  r = await run('https://jobs.smartrecruiters.com/Acme', [{ totalFound: 1, content: [{ id: '5', name: 'SWE', releasedDate: iso(2), location: { fullLocation: 'Fremont, CA, United States', remote: true } }] }]);
  assert.deepEqual(r.jobs[0].locations, ['Fremont, CA, United States', 'Remote']);
  r = await run('https://careers.amd.com', [{ totalCount: 1, jobs: [{ data: { slug: '9', title: 'SoC Engineer', full_location: 'Austin, Texas', posted_date: iso(1), description: '<p>Verilog</p>' } }] }]);
  assert.deepEqual([r.jobs[0].url, r.jobs[0].description], ['https://careers.amd.com/jobs/9?lang=en-us', 'Verilog']);
});
test('stops asking once a page has nothing recent', async () => {
  const page = (d) => ({ data: { count: 500, positions: [{ id: 1, name: 'SWE', positionUrl: '/careers/job/1', postedTs: Date.parse(iso(d)) / 1000, standardizedLocations: ['Redmond, WA, US'] }] } });
  const r = await run('https://apply.careers.microsoft.com/careers', [page(1), page(3), page(30), page(40)]);
  assert.equal(r.asked.length, 3); assert.equal(r.jobs.length, 2);
});
test('waits and tries again when a site says to slow down, and keeps pages already read', async () => {
  let n = 0;
  const page = { data: { count: 500, positions: [{ id: 1, name: 'SWE', positionUrl: '/careers/job/1', postedTs: Date.now() / 1000 }] } };
  const web = { gap: 1, json: async () => { n++; if (n === 2) throw new Error('429'); if (n > 3) throw new Error('500'); return page; } };
  assert.equal((await S.list(S.siteFrom('https://acme.eightfold.ai/careers'), web, 7)).length, 2);
  await assert.rejects(S.list(S.siteFrom('https://acme.eightfold.ai/careers'), web, 7));
});
