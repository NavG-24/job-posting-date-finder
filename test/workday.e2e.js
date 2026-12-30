// Runs the unmodified extension through a five-step Workday-style application with a made-up person.
// node test/workday.e2e.js   (fixtures/workday.js is workday.jsx bundled with esbuild)
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), assert = require('assert'), os = require('os');
const src = path.join(__dirname, '..'), d = fs.mkdtempSync(os.tmpdir() + '/jobwd-');
fs.cpSync(src, d, { recursive: true, filter: (f) => !/\.git$|\/test$/.test(f) });
const RESUME = `Sam Rivera
Springfield, IL | (555) 010-0199 | US Citizen | github.com/sam-example | www.linkedin.com/in/sam-example | sam@example.com
Education
Example University - School of Engineering - Springfield, IL
Bachelor of Science - Computer Engineering [Aug 2023 - May 2027]
GPA: 3.42/4.0
Experience
Acme Devices [ACME] – Austin, TX, USA
Firmware Intern [Jan 2026 - Aug 2026]
• Wrote drivers for a sensor board and cut the test time
from hours to minutes.
• Reviewed code.
Example Labs – Chicago, IL, USA
Lab Assistant [Sep 2024 - Present]
• Helped students.
Campus Involvement
Robotics Club
Team Lead [Aug 2023 - May 2024]
• Ran meetings.
Skills
Languages: C, C++, Python, SQL, R, Verilog
Tools: Git, SPI, React.js`;
const URL_ = 'https://demo.wd5.myworkdayjobs.com/en-US/Careers/job/Austin/Software-Engineer-I_1/apply/applyManually';
(async () => {
  const c = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, viewport: { width: 1100, height: 900 }, args: ['--disable-extensions-except=' + d, '--load-extension=' + d] });
  const errs = [];
  await c.route(/^https?:/, (r) => r.request().url().includes('demo.wd5') ? (r.request().url().includes('/apply/') ? r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Apply</title><style>body{font:15px sans-serif;max-width:700px;margin:20px auto 280px}li{display:inline;margin-right:9px}input:not([type]),textarea{width:90%}</style><div id=root></div><script>' + fs.readFileSync(path.join(__dirname, 'fixtures/workday.js'), 'utf8') + '</script>' }) : r.fulfill({ status: 404, body: '' })) : r.fulfill({ status: 404, body: '' }));
  const w = c.serviceWorkers()[0] || await c.waitForEvent('serviceworker'), id = w.url().split('/')[2];
  w.on('console', (x) => console.log('SW', x.text()));
  const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`chrome-extension://${id}/jobs.html`);
  // The popup always offers filling; without a resume it leads to the page that adds one
  const popup = async () => {
    const page = await c.newPage(); await page.goto(URL_);
    const tab = await w.evaluate(async () => (await chrome.tabs.query({})).filter((t) => (t.url || '').includes('demo.wd5')).pop().id);
    const pop = await c.newPage(); await pop.setViewportSize({ width: 380, height: 480 }); await pop.goto(`chrome-extension://${id}/popup.html?tab=${tab}`);
    await pop.waitForSelector('#fillHere:not([hidden])'); await pop.waitForSelector('#out h1');
    return { page, pop, text: (await pop.textContent('#fillHere')).trim() };
  };
  let x = await popup();
  assert.equal(x.text, 'Add your resume to fill this'); await x.pop.screenshot({ path: '/tmp/pop1.png' });
  const [added] = await Promise.all([c.waitForEvent('page'), x.pop.click('#fillHere')]); await added.waitForSelector('#me:not([hidden])');
  for (const y of [added, x.pop, x.page]) await y.close();
  await p.setInputFiles('#file', { name: 'Sam Resume.txt', mimeType: 'text/plain', buffer: Buffer.from(RESUME) });
  await p.waitForFunction(() => /now used/.test(document.querySelector('#fileMsg').textContent));
  assert.equal(await p.locator('#history .job').count(), 3);
  x = await popup();
  assert.equal(x.text, 'Fill this application');
  await x.pop.screenshot({ path: '/tmp/pop2.png' });
  await x.pop.click('#fillHere').catch(() => {});
  await x.page.waitForFunction(() => window.V['name--firstName'] === 'Sam', null, { timeout: 20000 });
  await x.page.waitForTimeout(3000); if (!x.pop.isClosed()) await x.pop.close(); await x.page.close();
  assert.equal(await p.locator('#education .job').count(), 1); assert(await p.isChecked('#gpaPrivate')); assert(await p.isVisible('#gpaNote'));
  await p.screenshot({ path: '/tmp/me.png', fullPage: true });
  await p.locator('#history .job summary').first().click();
  await p.locator('#historyCard').screenshot({ path: '/tmp/w0.png' });
  await p.evaluate(async (url) => {
    await chrome.storage.local.set({ apps: { a: { id: 'a', title: 'Software Engineer I', company: 'Demo', url, applyUrl: url, status: 'draft', created: Date.now(), date: { kind: 'posted', time: Date.now() } } } });
    await chrome.runtime.sendMessage({ type: 'open', appId: 'a', active: true });
  }, URL_);
  const app = () => w.evaluate(async () => (await chrome.storage.local.get('apps')).apps.a);
  const g = await (async () => { for (;;) { const x = c.pages().find((y) => y.url().includes('demo.wd5')); if (x) return x; await p.waitForTimeout(200); } })();
  g.on('pageerror', (e) => errs.push(e.message));
  const cdp = await c.newCDPSession(g);
  const barText = async () => { const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true }); let out = null; const txt = (n) => (n.nodeName === 'STYLE' ? '' : (n.nodeValue || '') + (n.children || []).map(txt).join(' ')); (function f(n) { if ((n.attributes || []).includes('job-draft-bar')) out = (n.shadowRoots || []).map(txt).join(' '); (n.children || []).forEach(f); })(root); return out || ''; };
  const settled = async (step) => { await g.waitForFunction((s) => window.STEP === s && document.querySelector('[data-automation-id^="applyFlow"][data-automation-id$="Page"] h2'), step); await g.waitForTimeout(2500); for (let i = 0; i < 90; i++) { const t = await barText(); if (t && !/Filling in/.test(t)) return t; await g.waitForTimeout(500); } throw new Error('never finished ' + step); };
  const V = () => g.evaluate(() => window.V), next = () => g.click('[data-automation-id=pageFooterNextButton]');
  const clickBar = async (text) => { const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true }); let hit; const txt = (n) => (n.nodeValue || '') + (n.children || []).map(txt).join(''); (function f(n) { if (n.nodeName === 'BUTTON' && txt(n) === text) hit = n; for (const k of [...(n.children || []), ...(n.shadowRoots || [])]) f(k); })(root); assert(hit, 'bar button ' + text); const { model } = await cdp.send('DOM.getBoxModel', { nodeId: hit.nodeId }); await g.mouse.click((model.content[0] + model.content[2]) / 2, (model.content[1] + model.content[5]) / 2); };

  let t = await settled('My Information'), v = await V();
  console.log(t, v);
  assert.equal(v['name--firstName'], 'Sam'); assert.equal(v['address--city'], 'Springfield'); assert.equal(v['address--state'], 'Illinois'); assert.equal(v['phone--type'], 'Home Cellular');
  assert.equal(v['country--country'], 'United States of America'); assert.equal(v['phone--code'], 'United States of America (+1)');
  // A country the person then picks by hand stays
  await g.click('#country--country'); await g.click('text="India"'); await g.waitForTimeout(700); await clickBar('Fill this page'); await g.waitForTimeout(800); await settled('My Information');
  assert.equal((await V())['country--country'], 'India');
  assert.match(t, /How Did You Hear/); assert.match(t, /previously worked/); assert(!/Approve and submit/.test(t));

  await next(); t = await settled('My Experience'); v = await V();
  console.log(t, v);
  await g.screenshot({ path: '/tmp/w1.png', fullPage: true });
  const val = (re) => Object.entries(v).filter(([k]) => re.test(k)).map(([, x]) => x);
  assert.deepEqual(val(/jobTitle/), ['Firmware Intern', 'Lab Assistant']); assert.deepEqual(val(/companyName/), ['Acme Devices (ACME)', 'Example Labs']);
  assert.deepEqual(val(/--location/), ['Austin, TX, USA', 'Chicago, IL, USA']); assert.deepEqual(val(/startDate/), ['1/2026', '9/2024']); assert.equal(val(/endDate/)[0], '8/2026');
  assert.equal(v['1cur'], true); assert.match(val(/roleDescription/)[0], /test time from hours to minutes\.\n• Reviewed/);
  assert.deepEqual(val(/schoolName/), ['Example University']); assert.deepEqual(val(/degree/), ['Bachelors (±16 years of education)']); assert.deepEqual(val(/fieldOfStudy/), ['Computer Engineering']);
  assert.deepEqual([...val(/firstYear/), ...val(/lastYear/)], ['2023', '2027']);
  assert.deepEqual(val(/gradeAverage/), [''], 'a private GPA is never filled in');
  assert.equal(v['skills--skills'], 'Python (Programming Language)|C++ (Programming Language)|C (Programming Language)|R (Programming Language)|SQL (Programming Language)|Verilog|React.js|Git');
  assert.equal(v.cv, 'Sam Resume.txt'); assert.equal(v['#Certifications'], 0); assert.equal(v['#Websites'], 2);
  assert.match(t, /This page is ready to check/); assert(!/Approve and submit/.test(t));
  // Dragging moves the popup, and it stays there on the next step
  const spot = async () => { const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true }); let hit; (function f(n) { if (n.nodeName === 'SECTION' && (n.attributes || []).includes('Job application draft')) hit = n; for (const k of [...(n.children || []), ...(n.shadowRoots || [])]) f(k); })(root); const { model } = await cdp.send('DOM.getBoxModel', { nodeId: hit.nodeId }); return [Math.round(model.border[0]), Math.round(model.border[1])]; };
  const [sx, sy] = await spot();
  await g.mouse.move(sx + 30, sy + 14); await g.mouse.down(); await g.mouse.move(sx - 100, sy - 300, { steps: 6 }); await g.mouse.up();
  const put = await spot(); assert.deepEqual(put, [sx - 130, sy - 314]); await g.screenshot({ path: '/tmp/drag.png' });
  // Filling again changes nothing and adds nothing
  await clickBar('Fill this page'); await g.waitForTimeout(800); await settled('My Experience');
  assert.deepEqual(await V(), v);
  await next(); t = await settled('Application Questions'); v = await V(); console.log(t, v);
  assert.deepEqual(await spot(), put);
  assert.equal(v.q1, 'Yes'); assert.equal(v.q2, 'No'); assert.equal(v.q3, null); assert.match(t, /relocate/);
  await next(); t = await settled('Voluntary Disclosures'); v = await V(); console.log(t, v);
  assert.equal(v.gender, null); assert.equal(await g.isChecked('#terms'), false);
  assert.equal(await g.evaluate(() => window.SENT), undefined);
  await next(); t = await settled('Review'); console.log(t); assert.match(t, /Approve and submit/); assert.equal(await g.evaluate(() => window.SENT), undefined);
  await clickBar('Approve and submit'); await g.waitForTimeout(2500);
  assert.equal(await g.evaluate(() => window.SENT), 1); assert.equal((await app()).status, 'submitted');
  assert.deepEqual(errs, []); console.log('workday passed'); await c.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
