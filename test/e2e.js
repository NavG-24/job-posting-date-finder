// Loads the real extension in Chromium against local copies of page shapes seen on live sites.
const { chromium } = require('playwright'); const http=require('http'),fs=require('fs'),path=require('path');
const ld=o=>`<script type="application/ld+json">${JSON.stringify({'@type':'JobPosting',...o})}</script>`;
const P={'/ld/12345':'<h1>Data Analyst</h1>'+ld({title:'Data Analyst',datePosted:'2026-10-14',dateModified:'2026-12-01'}),
'/repost/12345':'<h1>Engineer</h1>'+ld({title:'Senior Platform Engineer',datePosted:'2026-12-20'})+`<script type="application/json">{"job":{"id":12345,"postedDate":"2026-03-02"}}</script>`,
'/list':ld({title:'A',datePosted:'2026-10-01'})+ld({title:'B',datePosted:'2026-10-02'}),'/none':'<h1>Barista</h1><p>Apply now</p>'};
(async()=>{const s=http.createServer((q,r)=>{r.setHeader('content-type','text/html');r.end('<!doctype html><title>t</title>'+(P[q.url]||''))}).listen(8123);
const d='/tmp/extcopy';fs.rmSync(d,{recursive:true,force:true});fs.cpSync(path.join(__dirname,'..'),d,{recursive:true,filter:(f)=>!/\.git|test$/.test(f)});
const m=JSON.parse(fs.readFileSync(d+'/manifest.json'));m.host_permissions.push('http://localhost/*');m.background={service_worker:'bg.js'};fs.writeFileSync(d+'/bg.js','');fs.writeFileSync(d+'/manifest.json',JSON.stringify(m));
const c=await chromium.launchPersistentContext('',{channel:'chromium',headless:true,args:['--disable-extensions-except='+d,'--load-extension='+d]});
const w=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');const id=w.url().split('/')[2];
for(const u of Object.keys(P)){const g=await c.newPage();await g.goto('http://localhost:8123'+u);
const tab=await w.evaluate(async u=>(await chrome.tabs.query({})).find(t=>t.url&&t.url.endsWith(u)).id,u);
const p=await c.newPage();p.on('pageerror',e=>console.log('ERR',e));await p.setViewportSize({width:320,height:400});await p.emulateMedia({colorScheme:u=='/repost/12345'?'dark':'light'});
await p.goto(`chrome-extension://${id}/popup.html?tab=${tab}`);await p.waitForSelector('h1');console.log(u,'=>',(await p.innerText('body')).replace(/\n+/g,' | '));await p.screenshot({path:`/tmp/s${u.replace(/\//g,'_')}.png`});}
await c.close();s.close()})().catch(e=>{console.error(e);process.exit(1)});
