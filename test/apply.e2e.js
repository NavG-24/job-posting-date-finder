// Drives the real extension through resume upload, matching, three drafts and approval, on sample forms.
// RESUME=/path/to/resume.pdf CITY='City, ST, USA' node test/apply.e2e.js   (form.js is form.jsx bundled with esbuild)
const {chromium}=require('playwright');const fs=require('fs');const assert=require('assert');
const path=require('path'),src=path.join(__dirname,'..'),d=fs.mkdtempSync(require('os').tmpdir()+'/jobext-');fs.cpSync(src,d,{recursive:true,filter:f=>!/\.git$|\/test$/.test(f)});
const m=JSON.parse(fs.readFileSync(d+'/manifest.json'));m.host_permissions.push('https://*/*','http://*/*');delete m.minimum_chrome_version;m.content_security_policy.extension_pages=m.content_security_policy.extension_pages.replace('https:','https: http:');fs.writeFileSync(d+'/bg.js',fs.readFileSync(d+'/bg.js','utf8').replace("x.protocol === 'https:'",'true').replace("HOSTS = [","HOSTS = ['forms.example:8123',").replace('endsWith(`.${h}`)','endsWith(h)'));fs.writeFileSync(d+'/apply.js',fs.readFileSync(d+'/apply.js','utf8').replace("location.protocol === 'https:' &&",'').replace('endsWith(`.${h}`)','endsWith(h)'));for(const x of ['match.js','jobs.js'])fs.writeFileSync(d+'/'+x,fs.readFileSync(d+'/'+x,'utf8').replaceAll('/^https:\\/\\//','/^https?:\\/\\//'));fs.writeFileSync(d+'/manifest.json',JSON.stringify(m));
const NOW=Date.now(),gh=(id,title,o={})=>({id,title,absolute_url:`http://${o.host||'f'}.example:8123/jobs/${id}`,location:{name:o.at||'Austin, TX'},first_published:new Date(NOW-(o.days??1)*864e5).toISOString()});
const JOBS=[gh(1,'Embedded Software Engineer 1',{host:'acme'}),gh(2,'Software Engineer New Grad',{host:'framed'}),gh(3,'Software Engineer 1',{host:'old',at:'Dallas, TX'}),gh(4,'Software Engineer 1',{at:'Remote in USA'}),gh(5,'Software Engineer 1',{days:20}),gh(6,'Software Engineer, Systems')];
fs.writeFileSync(d+'/companies.json','[["Acme","https://job-boards.greenhouse.io/acme"],["Wd","https://wd.wd5.myworkdayjobs.com/Careers"],["Broken","https://jobs.lever.co/broken"]]');
const css='<style>.vh{position:absolute;width:1px;height:1px;overflow:hidden;opacity:0}body{font:16px sans-serif;max-width:640px;margin:20px auto 260px}.field{margin:12px 0}input:not([type]),textarea{width:100%}</style>';
const form='<!doctype html><title>Apply</title>'+css+'<div id=root></div><script src="/form.js"></script>';
const site=require('http').createServer((q,r)=>{const h=q.headers.host;const b=q.url==='/form.js'?fs.readFileSync(path.join(__dirname,'fixtures/form.js'),'utf8'):h.startsWith('framed')?'<!doctype html><title>x</title><h1>Careers</h1><iframe src="http://forms.example:8123/embed" style="width:700px;height:1400px"></iframe><iframe src="http://tracker.example:8123/ad" style="width:700px;height:900px"></iframe>':h.startsWith('old')?form.replace('<div id=root>','<script type="application/ld+json">{"@type":"JobPosting","title":"Software Engineer 1","datePosted":"2026-08-01"}</script><div id=root>'):form;r.setHeader('content-type',q.url==='/form.js'?'text/javascript':'text/html');r.end(b)}).listen(8123);
(async()=>{const c=await chromium.launchPersistentContext('',{channel:'chromium',headless:true,viewport:{width:1100,height:850},args:['--host-resolver-rules=MAP *.example 127.0.0.1','--proxy-bypass-list=*.example','--disable-extensions-except='+d,'--load-extension='+d]});
const errs=[];
await c.route(/^https?:/,r=>{const u=new URL(r.request().url());const H=b=>r.fulfill({contentType:'text/html',body:b});const Jn=b=>r.fulfill({json:b,headers:{'access-control-allow-origin':'*'}});
 if(u.host==='api.lever.co')return r.fulfill({status:404,body:''});
 if(u.host==='boards-api.greenhouse.io')return Jn(u.pathname.endsWith('/jobs')?{jobs:JOBS}:{content:u.pathname.endsWith('/6')?'We need 5+ years of professional experience':'&lt;p&gt;Python, C++&lt;/p&gt;',first_published:JOBS.find(j=>u.pathname.endsWith('/'+j.id)).first_published});
 if(u.host==='wd.wd5.myworkdayjobs.com')return Jn(r.request().method()==='POST'?{jobPostings:[{title:'FPGA Engineer 1',externalPath:'/job/US-TX-Austin/FPGA_9',locationsText:'2 Locations',postedOn:'Posted Today'}]}:{jobPostingInfo:{jobDescription:'<p>Verilog. 0-2 years of experience</p>',startDate:new Date().toISOString().slice(0,10),location:'US, TX, Austin'}});
 return r.continue()});
const w=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');const id=w.url().split('/')[2];w.on('console',x=>console.log('SW',x.text()));
const p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));p.on('console',x=>x.type()==='error'&&errs.push(x.text()));
await p.goto(`chrome-extension://${id}/jobs.html`);
await p.screenshot({path:'/tmp/u0.png'});
await p.setInputFiles('#file',{name:'My Resume.pdf',mimeType:'application/pdf',buffer:fs.readFileSync(process.env.RESUME)});
await p.waitForFunction(()=>/now used/.test(document.querySelector('#fileMsg').textContent),null,{timeout:20000});
await p.screenshot({path:'/tmp/u1.png',fullPage:true});
await p.click('[data-tab=matches]');await p.click('#search');await p.waitForFunction(()=>!document.querySelector('#search').disabled&&document.querySelectorAll('#list li').length);
const names=await p.$$eval('#list .meta',x=>x.map(y=>[...y.children].map(z=>z.textContent).join(' · ')));console.log(names);
assert.equal(names.length,4);assert(names.some(n=>/^Wd · US, TX, Austin/.test(n)));assert.match(await p.textContent('#summary'),/from Broken/);
for(const l of await p.$$('#list li'))if(!/FPGA/.test(await l.textContent()))await (await l.$('input')).check();
await p.screenshot({path:'/tmp/u2.png',fullPage:true});
await p.click('#batch button');
const S=()=>w.evaluate(async()=>(await chrome.storage.local.get('apps')).apps);
let a;for(let i=0;i<60;i++){await p.waitForTimeout(500);a=Object.values(await S());if(a.length===3&&a.every(x=>x.status==='review'&&x.fields))break;}
console.log(a.map(x=>[x.title,x.status,x.filled,x.missing,x.canSubmit,x.warning,x.error]));
await p.screenshot({path:'/tmp/u3.png',fullPage:true});
const pg=h=>c.pages().find(x=>x.url().includes(h));
const clickBar=async(g,text)=>{await g.bringToFront();const s=await c.newCDPSession(g);const {root}=await s.send('DOM.getDocument',{depth:-1,pierce:true});let hit;const txt=n=>(n.nodeValue||'')+(n.children||[]).map(txt).join('');
 (function f(n){if(n.nodeName==='BUTTON'&&txt(n)===text)hit=n;for(const k of [...(n.children||[]),...(n.shadowRoots||[])])f(k)})(root);assert(hit,'bar button '+text);const {model}=await s.send('DOM.getBoxModel',{nodeId:hit.nodeId});await g.mouse.click((model.content[0]+model.content[2])/2,(model.content[1]+model.content[5])/2)};
const g=pg('acme.example');await g.bringToFront();await g.waitForTimeout(500);await g.screenshot({path:'/tmp/u4.png'});
const v=await g.evaluate(()=>S);console.log(v);assert(!v.gender&&!v.vet&&!v.ca&&!v.why&&!v.cl);assert.equal(v.auth,'Yes');assert.equal(v.sp,'No');assert.equal(v.loc,process.env.CITY);assert(/My Resume.pdf:\d+/.test(v.resume));
assert.equal(await g.evaluate(()=>window.SENT),undefined);
await clickBar(g,'Approve and submit');await g.waitForTimeout(1200);assert.equal(await g.evaluate(()=>window.SENT),undefined,'blocked while required answer is empty');
await g.click('input[name=relo] >> nth=0');
await g.evaluate(()=>document.querySelector('#job-draft-bar').click());await g.waitForTimeout(500);assert.equal(await g.evaluate(()=>window.SENT),undefined);
await clickBar(g,'Approve and submit');await g.waitForTimeout(3000);assert.equal(await g.evaluate(()=>window.SENT),1);await g.screenshot({path:'/tmp/u5.png'});
const st=await w.evaluate(()=>chrome.storage.local.get(['apps','answers']));console.log(Object.values(st.apps).map(x=>x.title+':'+x.status),st.answers);
const f=pg('framed.example');await clickBar(f,'Fill this page');await f.waitForTimeout(6000);
const fv=await f.frames().find(x=>x.url().includes('embed')).evaluate(()=>S);console.log('frame',fv.first_name,fv.radio);assert.equal(fv.radio,'Yes','learned answer reused');
const ad=await f.frames().find(x=>x.url().includes('tracker')).evaluate(()=>S);assert(!ad.first_name&&!ad.email&&!ad.resume,'other frames get nothing');
await clickBar(f,'Approve and submit');await f.waitForTimeout(3500);
console.log(Object.values(await S()).map(x=>x.title+':'+x.status));
// A draft tab that moves to another site is not filled until the person asks
const o=pg('old.example');await o.goto('http://elsewhere.example:8123/x');await o.waitForTimeout(3500);assert.equal((await o.evaluate(()=>S)).first_name,'','other site left alone');
await clickBar(o,'Fill this page');await o.waitForTimeout(5000);assert.equal((await o.evaluate(()=>S)).first_name,'Sam');
// Pages can't read saved details through the extension's own scripts
const peek=await w.evaluate(async()=>{const t=(await chrome.tabs.query({})).find(x=>(x.url||'').includes('elsewhere'));return (await chrome.scripting.executeScript({target:{tabId:t.id},func:async()=>{try{return Object.keys(await chrome.storage.local.get()).length}catch{return 'blocked'}}}))[0].result});assert.equal(peek,'blocked');console.log('security checks passed');
await p.bringToFront();await p.waitForTimeout(300);await p.screenshot({path:'/tmp/u6.png',fullPage:true});
await p.emulateMedia({colorScheme:'dark'});await p.setViewportSize({width:420,height:850});await p.click('[data-tab=matches]');await p.screenshot({path:'/tmp/u7.png'});await p.setViewportSize({width:1100,height:850});await p.screenshot({path:'/tmp/u8.png'});
await c.close();site.close();console.log('errors',errs);process.exit(0);})().catch(e=>{console.error(e);process.exit(1)});
