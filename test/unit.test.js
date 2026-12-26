const test = require('node:test'), assert = require('node:assert');
require('../finder.js');
const J = globalThis.JobDate;
const none = async () => null;
const iso = (e) => new Date(e.time).toISOString();
const day = (e) => { const d = new Date(e.time); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-'); };
const ld = (...o) => o.map((x) => `<script type="application/ld+json">${JSON.stringify(x)}</script>`).join('');
const JP = (o) => ({ '@context': 'https://schema.org', '@type': 'JobPosting', ...o });
const page = (url, html = '', o = {}) => ({ url, html, freshHtml: html, titles: [], links: [], ...o });

test('greenhouse embedded in company site, falls back to the domain as board name', async () => {
  const asked = [];
  const api = async (u) => { asked.push(u); return u.includes('/stripe/') ? { id: 8332467, title: 'AE', first_published: '2026-11-06T10:32:55-05:00', updated_at: '2026-12-15T17:31:50-05:00' } : null; };
  const r = await J.find(page('https://stripe.com/jobs/search?gh_jid=8332467'), api, none);
  assert.equal(iso(r.best), '2026-11-06T15:32:55.000Z');
  assert.equal(r.others[0].kind, 'updated');
});
test('greenhouse board name comes from the embed script', () => {
  const t = J.detect('https://acme.com/careers?gh_jid=123456', '<script src="https://boards.greenhouse.io/embed/job_board/js?for=acmeinc"></script>');
  assert.equal(t[0].boards[0], 'acmeinc');
  assert.ok(!t[0].boards.includes('embed'));
});
test('greenhouse own page', () => {
  assert.deepEqual(J.detect('https://job-boards.greenhouse.io/figma/jobs/5426468004')[0].boards[0], 'figma');
});
test('lever milliseconds, labelled created with caveat; JSON-LD posted agrees', async () => {
  const id = '6ed76ce8-4156-4b60-b120-403538bd66cd';
  const r = await J.find(page(`https://jobs.lever.co/palantir/${id}`), async () => ({ createdAt: 1786469891368, text: 'x' }), none);
  assert.equal(r.best.kind, 'created'); assert.equal(iso(r.best), '2026-08-11T17:38:11.368Z'); assert.equal(r.notes.length, 1);
  const r2 = await J.find(page(`https://jobs.lever.co/palantir/${id}`, ld(JP({ datePosted: '2026-08-11' }))), async () => ({ createdAt: 1786469891368 }), none);
  assert.equal(r2.best.kind, 'posted'); assert.equal(day(r2.best), '2026-8-11'); assert.match(r2.notes.join(), /created/);
});
test('recruitee non-ISO date', () => assert.equal(iso(J.parseDate('2026-12-15 10:26:39 UTC')), '2026-12-15T10:26:39.000Z'));
test('date-only never shifts a day', () => {
  for (const v of ['2026-08-11', '2026-08-11T00:00:00Z', '2026-08-11T00:00:00.000+00:00']) assert.equal(day(J.parseDate(v)), '2026-8-11');
});
test('junk and future dates rejected', () => { for (const v of ['', null, 'soon', '2099-01-01', 0, '1970-01-01']) assert.equal(J.parseDate(v), null); });
test('workday path, with locale, details view and apply', () => {
  const p = (u) => J.detect(u)[0].path;
  assert.equal(p('https://nvidia.wd5.myworkdayjobs.com/en-US/Site/job/US-CA/Title_JR2028878'), '/wday/cxs/nvidia/Site/job/US-CA/Title_JR2028878');
  assert.equal(p('https://nvidia.wd5.myworkdayjobs.com/Site/details/Title_JR2028878?q=x'), '/wday/cxs/nvidia/Site/job/Title_JR2028878');
  assert.equal(J.detect('https://nvidia.wd5.myworkdayjobs.com/en-US/Site').length, 0);
});
test('last-edited alone is never the answer', async () => {
  const r = await J.find(page('https://a.com/job/1', ld(JP({ title: 'x', dateModified: '2026-10-01' }))), none, none);
  assert.equal(r.best, null); assert.equal(r.others.length, 1);
});
test('listing page is not given a random job date', async () => {
  const r = await J.find(page('https://a.com/careers', ld(JP({ title: 'A', datePosted: '2026-10-01' }), JP({ title: 'B', datePosted: '2026-10-05' }))), none, none);
  assert.equal(r.best, null); assert.equal(r.listing, true);
});
test('picks the right job among several by id', async () => {
  const r = await J.find(page('https://a.com/job/55555', ld(JP({ title: 'A', url: 'https://a.com/job/44444', datePosted: '2026-10-01' }), JP({ title: 'B', url: 'https://a.com/job/55555', datePosted: '2026-10-05' }))), none, none);
  assert.equal(day(r.best), '2026-10-5');
});
test('embedded page data: only the matching job', async () => {
  const s = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ jobs: [{ id: 777771, postedDate: '2026-01-01' }, { id: 777772, postedDate: '2026-09-09', createdAt: '2026-09-01T10:00:00Z' }], blog: { publishedAt: '2020-01-01' } })}</script>`;
  const r = await J.find(page('https://a.com/jobs/777772', s), none, none);
  assert.equal(day(r.best), '2026-9-9'); assert.equal(r.others.length, 1);
});
test('repost is flagged', async () => {
  const api = async () => ({ id: 5426468004, first_published: '2025-01-28T18:57:29-05:00' });
  const r = await J.find(page('https://boards.greenhouse.io/figma/jobs/5426468004', ld(JP({ datePosted: '2026-10-27' }))), api, none);
  assert.equal(new Date(r.best.time).getFullYear(), 2025); assert.match(r.notes.join(), /reposted/);
});
test('stale live copy of a single-page app loses to the fresh copy', async () => {
  const r = await J.find(page('https://a.com/j/2', ld(JP({ datePosted: '2026-02-02' })), { freshHtml: ld(JP({ datePosted: '2026-07-07' })) }), none, none);
  assert.equal(day(r.best), '2026-7-7');
});
test('a failing source does not hide the page data', async () => {
  const r = await J.find(page('https://jobs.lever.co/x/6ed76ce8-4156-4b60-b120-403538bd66cd', ld(JP({ datePosted: '2026-02-02' }))), async () => { throw 1; }, none);
  assert.equal(day(r.best), '2026-2-2');
});
