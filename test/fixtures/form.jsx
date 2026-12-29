import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import Select from 'react-select';
const yn=[{value:1,label:'Yes'},{value:0,label:'No'}];
function T({id,label,req,area}){const [v,s]=useState('');window.S=window.S||{};window.S[id]=v;const C=area?'textarea':'input';return <div className="field"><label htmlFor={id}>{label}{req&&<span>*</span>}</label><C id={id} value={v} aria-required={!!req} onChange={e=>s(e.target.value)}/></div>}
function D({id,label,req,options}){const [v,s]=useState(null);window.S[id]=v&&v.label;return <div className="field"><label htmlFor={id}>{label}{req&&'*'}</label><Select inputId={id} aria-required={!!req} value={v} onChange={s} options={options}/></div>}
function App(){const [f,sf]=useState(null),[done,sd]=useState(false),[r,sr]=useState('');window.S=window.S||{};window.S.resume=f&&f.name+':'+f.size;window.S.radio=r;
 if(done)return <h1>Thank you for applying</h1>;
 return <form onSubmit={e=>{e.preventDefault();window.SENT=(window.SENT||0)+1;window.VALS={...window.S};sd(true)}}><h1>Embedded Software Engineer</h1>
 <T id="first_name" label="First Name" req/><T id="last_name" label="Last Name" req/><T id="email" label="Email" req/><T id="phone" label="Phone"/>
 <D id="loc" label="Location (City)" req options={[{value:1,label:'Springfield, IL, USA'},{value:2,label:'Springfield, MA, USA'}]}/>
 <div className="field"><div className="upload-label">Resume/CV*</div><div><button type="button">Attach</button><label htmlFor="resume" className="vh">Attach</label><input id="resume" type="file" className="vh" onChange={e=>sf(e.target.files[0])}/>{f&&<p>{f.name}</p>}</div></div>
 <div className="field"><div className="upload-label">Cover Letter</div><div><label htmlFor="cl" className="vh">Attach</label><input id="cl" type="file" className="vh" onChange={e=>{window.S.cl=e.target.files.length}}/></div></div>
 <T id="li" label="LinkedIn Profile"/>
 <D id="auth" label="Are you legally authorized to work in the United States?" req options={yn}/><D id="sp" label="Will you now or in the future require sponsorship for employment visa status?" req options={yn}/>
 <D id="ca" label="Are you authorized to work in Canada?" options={yn}/>
 <fieldset><legend>Are you willing to relocate?*</legend>{['Yes','No'].map(x=><label key={x}><input type="radio" name="relo" required checked={r===x} onChange={()=>sr(x)}/> {x}</label>)}</fieldset>
 <T id="why" label="Why do you want to work here?" area/>
 <D id="gender" label="Gender" options={[{value:1,label:'Female'},{value:2,label:'Male'}]}/><D id="vet" label="Veteran Status" options={yn}/>
 <label><input type="checkbox" id="agree"/> I agree to the privacy policy</label>
 <button type="submit">Submit application</button></form>}
createRoot(document.getElementById('root')).render(<App/>);
