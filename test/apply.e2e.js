// Drives the real extension through resume upload, matching, three drafts and approval, on sample forms.
// RESUME=/path/to/resume.pdf CITY='City, ST, USA' node test/apply.e2e.js   (form.js is form.jsx bundled with esbuild)
const {chromium}=require('playwright');const fs=require('fs');const assert=require('assert');
const path=require('path'),src=path.join(__dirname,'..'),d='/tmp/extcopy';fs.rmSync(d,{recursive:true,force:true});fs.cpSync(src,d,{recursive:true,filter:f=>!/\.git$|\/test$/.test(f)});
const m=JSON.parse(fs.readFileSync(d+'/manifest.json'));m.host_permissions.push('https://*/*','http://*/*');for(const x of ['match.js','jobs.js'])fs.writeFileSync(d+'/'+x,fs.readFileSync(d+'/'+x,'utf8').replaceAll('/^https:\\/\\//','/^https?:\\/\\//'));fs.writeFileSync(d+'/manifest.json',JSON.stringify(m));
const now=Math.floor(Date.now()/1000),row=(o)=>({active:true,is_visible:true,date_posted:now-86400,locations:['Austin, TX'],degrees:["Bachelor's"],sponsorship:'Other',...o});
const L=[row({title:'Embedded Software Engineer 1',company_name:'Acme',url:'http://acme.example:8123/jobs/1'}),row({title:'Software Engineer New Grad',company_name:'Framed',url:'http://framed.example:8123/jobs/2'}),
 row({title:'Software Engineer 1',company_name:'OldCo',url:'http://old.example:8123/jobs/3'}),row({title:'Software Engineer 1',company_name:'Far',url:'http://f.example:8123/4',locations:['Remote in USA']}),row({title:'Software Engineer 1',company_name:'Stale',url:'http://f.example:8123/5',date_posted:now-20*86400}),
 row({title:'Software Engineer 1',company_name:'Lev',url:'https://jobs.lever.co/lev/6ed76ce8-4156-4b60-b120-403538bd66cd'}),row({title:'Software Engineer 1',company_name:'Repost',url:'https://job-boards.greenhouse.io/rep/jobs/123456'})];
const css='<style>.vh{position:absolute;width:1px;height:1px;overflow:hidden;opacity:0}body{font:16px sans-serif;max-width:640px;margin:20px auto 260px}.field{margin:12px 0}input:not([type]),textarea{width:100%}</style>';
const form='<!doctype html><title>Apply</title>'+css+'<div id=root></div><script src="/form.js"></script>';
const site=require('http').createServer((q,r)=>{const h=q.headers.host;const b=q.url==='/form.js'?fs.readFileSync(path.join(__dirname,'fixtures/form.js'),'utf8'):h.startsWith('framed')?'<!doctype html><title>x</title><h1>Careers</h1><iframe src="http://forms.example:8123/embed" style="width:700px;height:1400px"></iframe>':h.startsWith('old')?form.replace('<div id=root>','<script type="application/ld+json">{"@type":"JobPosting","title":"Software Engineer 1","datePosted":"2026-08-01"}</script><div id=root>'):form;r.setHeader('content-type',q.url==='/form.js'?'text/javascript':'text/html');r.end(b)}).listen(8123);
(async()=>{const c=await chromium.launchPersistentContext('',{channel:'chromium',headless:true,viewport:{width:1100,height:850},args:['--host-resolver-rules=MAP *.example 127.0.0.1','--proxy-bypass-list=*.example','--disable-extensions-except='+d,'--load-extension='+d]});
const errs=[];
await c.route(/^https?:/,r=>{const u=new URL(r.request().url());const H=b=>r.fulfill({contentType:'text/html',body:b});const Jn=b=>r.fulfill({json:b,headers:{'access-control-allow-origin':'*'}});
 if(u.pathname.includes('listings.json'))return Jn(L);
 if(u.host==='api.lever.co')return Jn({createdAt:Date.now()-864e5,descriptionPlain:'We need 5+ years of professional experience with Java.'});
 if(u.host==='boards-api.greenhouse.io')return Jn({content:'&lt;p&gt;Python&lt;/p&gt;',first_published:'2026-06-01T10:00:00-05:00'});
 return r.continue()});
const w=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');const id=w.url().split('/')[2];w.on('console',x=>console.log('SW',x.text()));
const p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));p.on('console',x=>x.type()==='error'&&errs.push(x.text()));
await p.goto(`chrome-extension://${id}/jobs.html`);
await p.screenshot({path:'/tmp/u0.png'});
await p.setInputFiles('#file',{name:'My Resume.pdf',mimeType:'application/pdf',buffer:fs.readFileSync(process.env.RESUME)});
await p.waitForFunction(()=>/now used/.test(document.querySelector('#fileMsg').textContent),null,{timeout:20000});
await p.screenshot({path:'/tmp/u1.png',fullPage:true});
await p.click('[data-tab=matches]');await p.click('#search');await p.waitForFunction(()=>!document.querySelector('#search').disabled&&document.querySelectorAll('#list li').length);
const names=await p.$$eval('#list .meta',x=>x.map(y=>y.textContent));console.log(names);
assert(!names.some(n=>/Far|Stale|Lev|Repost/.test(n)),'filters');assert.equal(names.length,3);
for(const b of await p.$$('#list input[type=checkbox]'))await b.check();
await p.screenshot({path:'/tmp/u2.png',fullPage:true});
await p.click('#batch button');
const S=()=>w.evaluate(async()=>(await chrome.storage.local.get('apps')).apps);
let a;for(let i=0;i<60;i++){await p.waitForTimeout(500);a=Object.values(await S());if(a.length===3&&a.every(x=>x.status==='review'&&x.fields))break;}
console.log(a.map(x=>[x.company,x.status,x.filled,x.missing,x.canSubmit,x.warning,x.error]));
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
const st=await w.evaluate(()=>chrome.storage.local.get(['apps','answers']));console.log(Object.values(st.apps).map(x=>x.company+':'+x.status),st.answers);
const f=pg('framed.example');await clickBar(f,'Fill this page');await f.waitForTimeout(6000);
const fv=await f.frames().find(x=>x.url().includes('embed')).evaluate(()=>S);console.log('frame',fv.first_name,fv.radio);assert.equal(fv.radio,'Yes','learned answer reused');
await clickBar(f,'Approve and submit');await f.waitForTimeout(3500);
console.log(Object.values(await S()).map(x=>x.company+':'+x.status));
await p.bringToFront();await p.waitForTimeout(300);await p.screenshot({path:'/tmp/u6.png',fullPage:true});
await p.emulateMedia({colorScheme:'dark'});await p.setViewportSize({width:420,height:850});await p.click('[data-tab=matches]');await p.screenshot({path:'/tmp/u7.png'});
await c.close();site.close();console.log('errors',errs);process.exit(0);})().catch(e=>{console.error(e);process.exit(1)});
