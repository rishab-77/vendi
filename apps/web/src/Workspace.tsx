import {useState,useEffect,type FormEvent} from 'react';
import {request,friendly,type Project,type Org,type Workspace,type User} from './lib/api';
import {usePolling} from './lib/usePolling';
import {InviteTeam} from './Invitations';

type Team=Org & Workspace;
const icons={
 projects:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 activity:'M2 12h5l3-9 4 18 3-9h5',
 reviews:'M6 8v8 M3 5a3 3 0 1 0 6 0a3 3 0 1 0-6 0M3 19a3 3 0 1 0 6 0a3 3 0 1 0-6 0M15 19a3 3 0 1 0 6 0a3 3 0 1 0-6 0M18 16V9q0-4-4-4h-2m3-3-3 3 3 3',
 team:'M6 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0M2 21v-2q0-5 8-5t8 5v2M17 4q6 3 0 7M19 15q3 1 3 5',
 settings:'M3 6h6m4 0h8M3 18h10m4 0h4M9 3h4v6H9zM13 15h4v6h-4z',
 folder:'M2 19V5h8l2 3h10v11z',
 branch:'M5 3v13m-3 3a3 3 0 1 0 6 0a3 3 0 1 0-6 0M16 6a3 3 0 1 0 6 0a3 3 0 1 0-6 0M19 9q0 9-11 9',
 play:'M6 4l14 8-14 8z',
 check:'M4 12l5 5L20 6'
};
export function Icon({name}:{name:keyof typeof icons}){return <svg aria-hidden="true" width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]}/></svg>}
export function Rail({page,admin,user,exit}:{page:string;admin:boolean;user:User;exit:()=>void}){
 return <aside className="rail"><a className="logotype" href="#projects"><img src="/vendi.svg" width="32" alt=""/>Vendi</a>
 <nav aria-label="Workspace">{(['projects','activity','reviews','team','settings'] as const).filter(k=>admin||k!=='reviews').map(k=>
 <a key={k} href={'#'+k} aria-current={page==='#'+k||k==='projects'&&page==='#session'?'page':undefined}><Icon name={k}/>{{projects:'Projects',reviews:'Review queue',team:'Team',activity:'Activity',settings:'Settings'}[k]}</a>)}</nav>
 <div className="foot"><a href="#demo"><Icon name="play"/>Interactive demo</a>
 <div className="profile"><b>{user.email.charAt(0).toUpperCase()}</b><span title={user.email}>{user.email}</span></div>
 <button className="quiet" onClick={exit}>Log out</button></div></aside>
}

type EventRow={id:string;startedAt:string;endedAt?:string;status:string;outcome?:string;prUrl?:string;branchName:string;user:{email:string};project:{name:string};_count:{messages:number}};
const state=(r:EventRow)=>r.outcome==='COMMITTED_TO_MAIN'?'Merged':r.prUrl?'PR created':r.outcome==='DISCARDED'?'Discarded':r.status.toLowerCase().replace('_',' ');
export function Activity({group,compact=false}:{group:Team;compact?:boolean}){
 const [rows,set]=useState<EventRow[]>(),[filter,choose]=useState('All'),[revision,retry]=useState(0);
 const error=usePolling(async signal=>{
  const data=await request<EventRow[]>('/orgs/'+group.id+'/activity','GET',undefined,signal);
  if(!signal.aborted)set(data);
 },30000,true,revision);
 if(error)return <p role="alert">Activity unavailable. <button className="quiet" onClick={()=>retry(x=>x+1)}>Retry</button></p>;
 if(!rows)return <p role="status">Loading activity…</p>;
 const days=Array.from({length:14},(_,i)=>{
  const date=new Date();date.setDate(date.getDate()+i-13);
  return {date,count:rows.filter(r=>new Date(r.startedAt).toDateString()===date.toDateString()).length};
 });
 const max=Math.max(1,...days.map(d=>d.count));
 const list=compact?rows.slice(0,4):rows.filter(r=>filter==='All'||(filter==='Pull requests'?r.prUrl:state(r)==='Merged'));
 return <section className="card timeline">
 <div className="row"><h3>{compact?'Recent activity':group.name}</h3>{compact?<a href="#activity">View history →</a>:<button className="quiet" onClick={()=>retry(x=>x+1)}>Refresh</button>}</div>
 {!compact&&<><p>{group.role==='ADMIN'?'Workspace sessions':'Your sessions'} · Latest {rows.length} of up to 50 · Chart shows starts in the last 14 days</p>
 <div className="metrics"><div><strong>{rows.length}</strong>Sessions</div><div><strong>{rows.filter(r=>r.prUrl).length}</strong>PRs created</div><div><strong>{rows.filter(r=>state(r)==='Merged').length}</strong>Merged in Vendi</div>
 <div className="bars" aria-label="Sessions started over the last 14 days">{days.map(({date,count})=><i key={date.getTime()} style={{height:4+count/max*46}} title={date.toLocaleDateString()+' · '+count+' sessions'}/>)}</div></div>
 <div className="segments">{['All','Pull requests','Merged'].map(k=><button className="quiet" key={k} aria-pressed={filter===k} onClick={()=>choose(k)}>{k}</button>)}</div></>}
 {!list.length&&<p>{rows.length?'No matching activity.':'Start an editing session to see its progress here.'}</p>}
 {list.map(r=><div className="event" key={r.id}><Icon name={r.prUrl?'reviews':'branch'}/><div><b>{r.project.name}</b><small>{r.user.email} · {r._count.messages} messages</small>
 {!compact&&<small>{r.branchName}{r.endedAt&&' · '+Math.max(1,Math.round((Date.parse(r.endedAt)-Date.parse(r.startedAt))/60000))+' min'}</small>}</div>
 {r.prUrl&&<a href={r.prUrl} target="_blank" rel="noreferrer">#{r.prUrl.split('/').pop()} ↗</a>}<span className={'pill '+state(r).split(' ')[0]}>{state(r)}</span>
 <time dateTime={r.startedAt}>{new Date(r.startedAt).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}</time></div>)}
 </section>
}
type Member={userId:string;role:string;user:{email:string;name?:string}};
export function Members({group,user}:{group:Team;user:User}){
 const [list,set]=useState<Member[]>([]),[revision,retry]=useState(0),[message,notify]=useState('');
 const path='/orgs/'+group.id+'/members';
 const error=usePolling(async signal=>{const data=await request<Member[]>(path,'GET',undefined,signal);if(!signal.aborted)set(data)},15000,true,revision);
 async function remove(m:Member){
  if(!confirm('Remove '+m.user.email+' from '+group.name+'? They will lose workspace access.'))return;
  try{await request(path+'/'+m.userId,'DELETE');retry(x=>x+1);notify('Member removed.')}catch(e){notify(friendly(e))}
 }
 return <div className="twocol"><section className="card"><h2>{group.name}</h2><p>{list.length} team members</p>
 {error!=null&&<p role="alert">Could not load members.</p>}{list.map(m=><div key={m.userId} className="member"><b>{m.user.email[0].toUpperCase()}</b><div>{m.user.email}{m.userId===user.id?' (you)':''}<small>{m.role==='ADMIN'?'Developer · Admin':'Member'}</small></div>
 {group.role==='ADMIN'&&m.userId!==user.id&&<button className="quiet" onClick={()=>remove(m)}>Remove</button>}</div>)}<p role="status">{message}</p></section>
 {group.role==='ADMIN'&&<InviteTeam org={group}/>}</div>
}
export function WorkspaceSettings({group,refresh}:{group:Team;refresh:()=>void}){
 const [name,set]=useState(group.name),[notice,notify]=useState('');
 const path='/orgs/'+group.id;
 async function change(remove=false){
  if(remove&&prompt('Permanent deletion affects the whole team. Type '+group.name+' to delete this workspace.')!==group.name)return;
  try{await request(path,remove?'DELETE':'PATCH',remove?undefined:{name:name.trim()});notify('Workspace updated.');refresh()}catch(e){notify(friendly(e))}
 }
 return <form className="card" onSubmit={e=>{e.preventDefault();void change()}}><h3>Workspace name</h3><label>Display name<input value={name} maxLength={120} required onChange={e=>set(e.target.value)}/></label>
 <div className="row"><button disabled={!name.trim()||name.trim()===group.name}>Save name</button><button className="quiet danger" type="button" onClick={()=>change(true)}>Delete workspace</button></div><p role="status">{notice}</p></form>
}

type Config={name:string;defaultBranch:string;allowedFilePatterns:string[];previewPort:number;backendPort?:number;maxSessionDurationMin:number;testCommand?:string;frontendStartCommand?:string;backendStartCommand?:string;backendUrlEnvVar:string;envVars:string[]};
export function ProjectSettings({project,group,close,refresh}:{project:Project;group:Team;close:()=>void;refresh:()=>void}){
 const path='/orgs/'+group.id+'/projects/'+project.id;
 const [data,set]=useState<Config>(),[error,fail]=useState(''),[busy,lock]=useState(false);
 useEffect(()=>{const c=new AbortController();request<Config>(path,'GET',undefined,c.signal).then(set).catch(e=>{if(!c.signal.aborted)fail(friendly(e))});return()=>c.abort()},[path]);
 async function save(e:FormEvent<HTMLFormElement>){
  e.preventDefault();const form=new FormData(e.currentTarget);
  const field=(k:string)=>String(form.get(k)??'').trim();
  const lines=(k:string)=>field(k).split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  lock(true);fail('');
  try{
   const vars:Record<string,string>=Object.create(null);
   for(const line of lines('variables')){
    const n=line.indexOf('=');
    if(n<1||!/^[A-Za-z_][A-Za-z0-9_]*$/.test(line.slice(0,n)))throw new Error('Use NAME=value on each line.');
    vars[line.slice(0,n)]=line.slice(n+1);
   }
   if(!lines('patterns').length)throw new Error('Include at least one editable path.');
   if(Object.keys(vars).length&&!confirm('Replace all saved sandbox environment variables?'))return;
   if(!confirm('Save this configuration and use your GitHub publishing token for future requests?'))return;
   await request(path,'PATCH',{name:field('name'),defaultBranch:field('defaultBranch'),allowedFilePatterns:lines('patterns'),previewPort:Number(field('previewPort')),maxSessionDurationMin:Number(field('maxSessionDurationMin')),testCommand:field('testCommand')||null,frontendStartCommand:field('frontendStartCommand')||null,backendStartCommand:field('backendStartCommand')||null,backendUrlEnvVar:field('backendUrlEnvVar'),backendPort:Number(field('backendPort'))||null,...(Object.keys(vars).length?{envVars:vars}:{})});
   refresh();close();
  }catch(err){fail(err instanceof Error?err.message:friendly(err))}finally{lock(false)}
 }
 async function remove(){
  if(prompt('Delete this project from Vendi? Your GitHub repository stays intact. Type '+project.name+' to confirm.')!==project.name)return;
  lock(true);try{await request(path,'DELETE');refresh();close()}catch(e){fail(friendly(e))}finally{lock(false)}
 }
 return <dialog ref={d=>{if(d&&!d.open)d.showModal()}} onCancel={close} className="configure"><div className="row"><h2>Project settings</h2><button className="quiet" onClick={close}>Close</button></div><p>{project.githubRepoFullName}</p>
 {data&&<form onSubmit={save}><div className="fields"><label>Project name<input name="name" defaultValue={data.name} required maxLength={120}/></label><label>Target branch<input name="defaultBranch" defaultValue={data.defaultBranch} required/></label>
 <label>Preview port<input type="number" min="1" max="65535" required name="previewPort" defaultValue={data.previewPort}/></label>
 <label>Session limit (minutes)<input name="maxSessionDurationMin" type="number" min="1" max="60" required defaultValue={data.maxSessionDurationMin}/></label></div>
 <label>Editable paths · one per line<textarea name="patterns" required rows={3} defaultValue={data.allowedFilePatterns.join('\n')}/></label>
 <label>Test command<input name="testCommand" defaultValue={data.testCommand??''}/></label>
 <details><summary>Full-stack preview &amp; environment</summary>
 <label>Frontend start command<input name="frontendStartCommand" defaultValue={data.frontendStartCommand??''}/></label>
 <label>Backend start command<input name="backendStartCommand" defaultValue={data.backendStartCommand??''}/></label>
 <label>Backend port<input type="number" min="1" max="65535" name="backendPort" defaultValue={data.backendPort??''}/></label>
 <label>Backend URL variable<input name="backendUrlEnvVar" required defaultValue={data.backendUrlEnvVar}/></label>
 <label>Sandbox variables · {data.envVars.join(', ')||'none configured'}<textarea autoComplete="off" name="variables" placeholder="NAME=value"/></label>
 <small>Leave blank to keep existing values. Only use disposable sandbox credentials. Project code can read these values.</small></details>
 <p>Saving makes you the publisher for future requests. In-app merges require main as the target.</p>
 <div className="row"><button disabled={busy}>Save project</button><button className="quiet danger" disabled={busy} type="button" onClick={remove}>Delete project</button></div></form>}
 {error&&<p role="alert">{error}</p>}</dialog>
}
