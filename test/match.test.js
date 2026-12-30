const test = require('node:test'), assert = require('node:assert');
require('../match.js');
require('../sites.js');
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
  assert.equal(r.country, 'United States'); assert.equal(M.readResume('Sam Rivera\nBangalore, KA, India').country, '');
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
  assert.equal(M.yearsAsked('Must have three years of experience'), 3);
  assert.equal(M.yearsAsked('1+ years with C\n3+ years designing boards'), 3);
  assert.equal(M.yearsAsked('BS with 4+ years of experience, or MS with 2 years of experience'), 2);
  assert.equal(M.yearsAsked('1+ years of experience\nPreferred qualifications\n5+ years in fintech'), 1);
  assert.equal(M.yearsAsked('Degree, or 5+ years of experience in lieu of a degree\nMatch vests on 2 year anniversary'), null);
  assert.ok(!fits({ title: 'Software Engineer Intern' }, { interns: false }));
  assert.ok(!fits({ description: 'Requires 4+ years of experience in C++' }));
  assert.ok(fits({ description: '0-2 years of experience' }));
  for (const title of ['Senior Software Engineer', 'Software Engineer III', 'Software Engineer PhD', 'Software Engineer New Grad 2025', 'Barista', 'Counsel, Data and AI', 'Principal Software Technical Product Manager', 'Data Analyst']) assert.ok(!fits({ title }), title);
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
test('Workday lists', () => {
  const b = M.boardFrom('https://acme.wd5.myworkdayjobs.com/en-US/Careers');
  assert.equal(b.api, 'https://acme.wd5.myworkdayjobs.com/wday/cxs/acme/Careers');
  const [x, y] = M.fromWorkday(b, { jobPostings: [{ title: 'Embedded Engineer 1', externalPath: '/job/US-CA-Santa-Clara/E_1', locationsText: '3 Locations', postedOn: 'Posted 3 Days Ago' }, { title: 'B', externalPath: '/job/X/B', locationsText: 'US, CA, Remote', postedOn: 'Posted 30+ Days Ago' }] }, now);
  assert.deepEqual([x.posted, x.locations, x.url], [now - 3 * DAY, ['US CA Santa Clara'], 'https://acme.wd5.myworkdayjobs.com/Careers/job/US-CA-Santa-Clara/E_1']);
  assert.ok(M.inUS('US CA Santa Clara') && M.inUS('US, CA, Santa Clara') && !M.inUS('Israel, Yokneam'));
  assert.equal(y.posted, now - 30 * DAY);
  assert.equal(M.daysAgo('whenever', now), 0);
  assert.equal(M.boardFrom('https://acme.wd1.myworkdayjobs.com/en-us/external/job/x').site, 'external', 'a language in the address is not the site name');
  assert.equal(M.boardFrom('https://acme.myworkdayjobs.com/careers').org, 'acme');
});
test('built-in companies all point at a careers page the search can read', () => {
  for (const [name, link] of require('../companies.json')) assert.ok(name && (M.boardFrom(link) || globalThis.JobSites.siteFrom(link)), name);
});
test('new-graduate openings rank above ones asking for experience', () => {
  const at = (description) => M.score(job({ description }), me(), now).score;
  assert.ok(at('Python. Currently pursuing a BS') > at('Python') && at('Python') > at('Python. 2+ years of experience'));
});
test('degree and role words', () => {
  assert.ok(!fits({ description: 'As our Senior Identity Engineer, you will own SSO' }));
  assert.ok(!fits({ description: 'Pursuing a PhD in computer science' }));
  assert.ok(fits({ description: 'BS, MS or PhD in computer science' }));
  assert.ok(!fits({ title: 'Legal Program Manager, AI' }));
});
test('reads work history', () => {
  const jobs = M.readJobs(`Sam Rivera
Professional Experience
Acme, Inc., Austin, TX  06/2025 - 08/2025
Software Engineer Intern
- Built a tool
that wrapped.
Example Labs | Jan 2024 – Present
Research Assistant
- Helped
Leadership & Activities
Robotics Club
Team Lead (Aug 2023 - May 2024)
Skills
Python, 2020 - 2021`);
  assert.deepEqual(jobs.map((j) => [j.title, j.company, j.location, j.from, j.to, j.current, j.use]), [
    ['Software Engineer Intern', 'Acme, Inc.', 'Austin, TX', '2025-06', '2025-08', false, true],
    ['Research Assistant', 'Example Labs', '', '2024-01', '', true, true],
    ['Team Lead', 'Robotics Club', '', '2023-08', '2024-05', false, false]]);
  assert.equal(jobs[0].about, '• Built a tool that wrapped.');
});
test('picks the degree a company\'s own list means', () => {
  globalThis.JobApply = { tools: {} }; require('../workday.js');
  const pick = (list, want) => list[globalThis.JobWorkday.degreeIndex(list, want)];
  const S = 'Bachelor of Science';
  assert.equal(pick(['Bachelors (±16 years of education)', 'Masters'], S), 'Bachelors (±16 years of education)');
  assert.equal(pick(['BA', 'BS', 'MS'], S), 'BS');
  assert.equal(pick(['Bachelor of Arts', 'Bachelor of Science', 'Master of Science'], S), 'Bachelor of Science');
  assert.equal(pick(["Associate's Degree", "Bachelor's Degree", "Master's Degree"], S), "Bachelor's Degree");
  assert.equal(pick(['Associates', 'Masters'], S), undefined, 'never picks a different level');
});
test('reads schools and GPA limits', () => {
  assert.deepEqual(M.readEducation(RESUME), [{ use: true, school: 'Example University', degree: 'Bachelor of Science', major: 'Computer Engineering', gpa: '', from: '2023-08', to: '2027-05' }]);
  const two = M.readEducation('Education\nExample University, Austin, TX\nM.S. in Computer Science, GPA: 3.9  May 2027\nOther College\nBachelor of Arts in Mathematics  Aug 2019 - May 2023\nSkills\nPython');
  assert.deepEqual(two.map((e) => [e.school, e.degree, e.major, e.gpa, e.from, e.to]), [['Example University', 'M.S.', 'Computer Science', '3.9', '', '2027-05'], ['Other College', 'Bachelor of Arts', 'Mathematics', '', '2019-08', '2023-05']]);
  const min = (t) => (M.gpaAsked(t) || {}).min;
  assert.equal(min('Minimum GPA of 3.5'), 3.5); assert.equal(min('a 3.0/4.0 GPA or higher'), 3); assert.equal(min('GPA (4.0 scale) at or above 3.2'), 3.2); assert.equal(min('version 3.5 of the API'), undefined);
  assert.ok(M.gpaAsked('3.5 GPA preferred').preferred);
  const d = { description: 'Python. Minimum GPA of 3.5 required' };
  assert.ok(!fits(d, { gpa: '3.2' })); assert.ok(fits(d, { gpa: '3.6' })); assert.ok(fits(d), 'kept, with a note, when the GPA is unknown');
  assert.ok(fits({ description: 'Python. 3.5 GPA preferred' }, { gpa: '3.2' }));
});
