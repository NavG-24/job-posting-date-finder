const test = require('node:test'), assert = require('node:assert');
require('../match.js');
const M = globalThis.JobMatch, now = Date.UTC(2026, 11, 29), DAY = 864e5;
const RESUME = `Sam Rivera
Springfield, IL | (555) 010-0199 | US Citizen | github.com/sam-example | www.linkedin.com/in/sam-example | sam@example.com
Education
Example University - School of Engineering - Springfield, IL
Bachelor of Science - Computer Engineering [Aug 2023 - May 2027]
Experience
Intern [Jun 2025 - Aug 2025]
Skills
Languages: C, C++, Python, SQL, R, Verilog
Tools: Git, SPI, React.js`;
const me = (o = {}) => { const skills = M.skillsIn(RESUME); return { ...M.readResume(RESUME), skills, strength: M.fieldStrength(skills), fields: ['software', 'embedded', 'hardware', 'ml'], usOnly: true, noRemote: true, maxYears: 2, maxDays: 7, ...o }; };
const job = (o) => ({ title: 'Software Engineer 1', company: 'Acme', url: 'https://a.example/1', locations: ['Austin, TX'], listed: now - DAY, ...o });
const fits = (o, m) => !!M.score(job(o), me(m), now);

test('reads details from a resume', () => {
  const r = M.readResume(RESUME);
  assert.deepEqual([r.firstName, r.lastName, r.email, r.city, r.school, r.major, r.graduation, r.authorized, r.sponsorship], ['Sam', 'Rivera', 'sam@example.com', 'Springfield, IL', 'Example University', 'Computer Engineering', '2027-05', 'Yes', 'No']);
  assert.equal(M.readResume('Sam Rivera\nPython').authorized, '', 'never assumes work authorization');
});
test('short skill names', () => {
  assert.deepEqual(M.skillsIn('C++, JavaScript'), ['JavaScript', 'C++']);
  assert.ok(!M.skillsIn('Go to market. R&D. Excel at work').some((s) => ['Go', 'R', 'Excel'].includes(s)));
});
test('US, on-site, last week', () => {
  assert.ok(fits({}));
  for (const l of [['Remote in USA'], ['Remote in USA', 'United States'], ['London, UK'], ['Toronto, ON, Canada'], ['Istanbul, Turkey']]) assert.ok(!fits({ locations: l }), l.join());
  assert.ok(fits({ locations: ['Remote in USA', 'Austin, TX'] }));
  assert.ok(!fits({ listed: now - 8 * DAY }));
  assert.ok(!fits({ posted: now - 90 * DAY }), 'a repost is judged by its real posting date');
  assert.ok(!fits({ listed: 0 }), 'no date, no claim that it is recent');
});
test('experience and level', () => {
  assert.equal(M.yearsAsked('2-4 years of professional experience'), 2);
  assert.equal(M.yearsAsked('Experience: 5+ years'), 5);
  assert.equal(M.yearsAsked('We are 20 years old'), null);
  assert.ok(!fits({ description: 'Requires 4+ years of experience in C++' }));
  assert.ok(fits({ description: '0-2 years of experience' }));
  for (const title of ['Senior Software Engineer', 'Software Engineer III', 'Software Engineer PhD', 'Software Engineer New Grad 2025', 'Barista', 'Data Analyst']) assert.ok(!fits({ title }), title);
  assert.ok(fits({ title: 'Software Engineer New Grad 2027' }));
  assert.ok(!fits({ degrees: ["Master's"] }));
});
test('visa rules only matter to people who need sponsorship', () => {
  assert.ok(fits({ sponsorship: 'U.S. Citizenship is Required' }));
  assert.ok(!fits({ sponsorship: 'Does Not Offer Sponsorship' }, { sponsorship: 'Yes' }));
});
test('duplicates count once; application page addresses', () => {
  assert.equal(M.rank([job({}), job({ url: 'https://a.example/1?utm_source=x' }), job({ url: 'https://b.example/9' })], me(), now).length, 1);
  const id = '6ed76ce8-4156-4b60-b120-403538bd66cd';
  assert.equal(M.applyUrl(`https://jobs.lever.co/acme/${id}`), `https://jobs.lever.co/acme/${id}/apply`);
  assert.equal(M.applyUrl(`https://jobs.ashbyhq.com/acme/${id}`), `https://jobs.ashbyhq.com/acme/${id}/application`);
  assert.deepEqual(M.boardFrom('https://job-boards.greenhouse.io/acme'), { ats: 'greenhouse', org: 'acme' });
  assert.equal(M.boardFrom('https://acme.example/careers'), null);
});
