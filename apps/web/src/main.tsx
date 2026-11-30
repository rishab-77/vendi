import {useEffect,useState,type FormEvent} from 'react';
import {createRoot} from 'react-dom/client';
import {api,ApiError,friendly,type User,type Org,type Workspace,type Project} from './lib/api';
import {usePolling} from './lib/usePolling';
import {SessionPage} from './SessionPage';
import './style.css';

function Login({signedIn}:{signedIn:(u:User)=>void}) {
  const [email,setEmail]=useState(''), [pending,setPending]=useState(false), [error,setError]=useState('');
  async function submit(e:FormEvent) {
    e.preventDefault();if(pending)return;setPending(true);setError('');
    try {signedIn(await api.login(email.trim()));} catch(e){setError(friendly(e));} finally {setPending(false);}
  }
  return <main className="login"><form onSubmit={submit}><h1>Development login</h1><label>Email address<input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></label>
    <button disabled={pending}>{pending?'Signing in…':'Sign in'}</button><p role="alert">{error}</p></form></main>;
}
function Settings() {
  return <main><h1>Settings</h1><div className="cards">{(['model','github'] as const).map(kind=><Secret key={kind} kind={kind}/>)}</div></main>;
}
function Secret({kind}:{kind:'model'|'github'}) {
  const [value,setValue]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
  async function save(e:FormEvent) {
    e.preventDefault();if(busy)return;setBusy(true);setStatus('');
    try {await (kind==='model'?api.modelKey(value.trim()):api.githubToken(value.trim()));setValue('');setStatus('Saved.');}
    catch(e){setStatus(friendly(e));}finally{setBusy(false);}
  }
  const label=kind==='model'?'Model API key':'GitHub token';
  return <form className="card" onSubmit={save}><label>{label}<input type="password" autoComplete="off" required value={value} onChange={e=>setValue(e.target.value)}/></label>
    <small>{kind==='model'?'Stores your personal key. The current agent uses the Gemini key configured on the server.':'Used for projects where you are the configured publisher.'}</small>
    <button disabled={busy||!value.trim()}>Save {label.toLowerCase()}</button><span role="status">{status}</span></form>;
}
type Group=Org & Workspace;
function Home({user,logout}:{user:User;logout:()=>void}) {
  const [groups,setGroups]=useState<Group[]|null>(null);
  const [page,setPage]=useState(location.hash);
  const [opening,setOpening]=useState('');
  const [problem,setProblem]=useState<{project:string;text:string}|null>(null);
  const [logoutError,setLogoutError]=useState('');
  const [selection,setSelection]=useState<{id:string;project:string}|null>(()=> {
    try{return JSON.parse(sessionStorage.getItem('vendi-session-'+user.id)||'null');}catch{return null;}
  });
  useEffect(()=>{const update=()=>setPage(location.hash);window.addEventListener('hashchange',update);return()=>window.removeEventListener('hashchange',update);},[]);
  const pollError=usePolling(async signal=>{
    const orgs=await api.orgs(signal);
    const data=await Promise.all(orgs.map(async org=>({...org,...await api.workspace(org.id,signal)})));
    if(!signal.aborted)setGroups(data);
  },5000);
  function enter(id:string,project:string){
    const value={id,project};sessionStorage.setItem('vendi-session-'+user.id,JSON.stringify(value));setSelection(value);location.hash='session';
  }
  async function start(p:Project){
    if(opening)return;setProblem(null);setOpening(p.id);
    try{const result=await api.start(p.id);enter(result.id,p.id);}
    catch(e){setProblem({project:p.id,text:friendly(e)});}finally{setOpening('');}
  }
  const group=groups?.find(g=>g.projects.some(p=>p.id===selection?.project));
  const project=group?.projects.find(p=>p.id===selection?.project);
  const admin=groups?.some(g=>g.role==='ADMIN');
  return <><header><a className="brand" href="#projects">Vendi</a><nav><a href="#projects">Projects</a>{admin&&<a href="#settings">Settings</a>}
    <button className="quiet" onClick={async()=>{try{await api.logout();logout();}catch(e){setLogoutError(friendly(e));}}}>Log out</button></nav></header>
    {(pollError||logoutError)?<p role="alert" className="notice">{logoutError||friendly(pollError)}</p>:null}
    {groups===null?<main role="status">Loading workspace…</main>:page==='#settings'&&admin?<Settings/>:
      page==='#session'&&selection&&group&&project?<SessionPage key={selection.id} id={selection.id} user={user} role={group.role} project={project}/>:
      <main><h1>Projects</h1>{!groups.length&&<p>Your account has no workspace yet.</p>}{groups.map(g=><section key={g.id}><h2>{g.name}</h2>
      {!g.projects.length&&<p>No projects yet.</p>}<div className="cards">{g.projects.map(p=><article className="card" key={p.id}>
      <span className="badge">{opening===p.id?'Starting':p.current?'Session active':p.otherPeople?'In use':'Available'}</span>
      <h3>{p.name}</h3><p>{p.githubRepoFullName}</p>{p.otherPeople>0&&<p>{people(p.otherPeople)}</p>}
      {problem?.project===p.id&&<p role="alert">{problem.text}</p>}
      {p.current?<button onClick={()=>enter(p.current!.id,p.id)}>Open session</button>:
      <button disabled={!!opening} onClick={()=>void start(p)}>{opening===p.id?'Starting… this can take a minute':problem?.project===p.id?'Retry start':'Start session'}</button>}
      </article>)}</div></section>)}</main>}</>;
}
export const people=(n:number)=>n+' other '+(n===1?'person is':'people are')+' working on this project right now.';
function App(){
  const [user,setUser]=useState<User|null|undefined>(undefined),[error,setError]=useState(''),[attempt,setAttempt]=useState(0);
  useEffect(()=>{
    const ac=new AbortController();
    function reset(){setUser(null);setError('');location.hash='login';}
    window.addEventListener('vendi:login',reset);
    api.me(ac.signal).then(u=>{if(!ac.signal.aborted)setUser(u);}).catch(e=>{if(!ac.signal.aborted&&!(e instanceof ApiError&&e.status===401))setError(friendly(e));});
    return()=>{ac.abort();window.removeEventListener('vendi:login',reset);};
  },[attempt]);
  if(user===undefined)return <main>{error?<><p role="alert">{error}</p><button onClick={()=>{setError('');setAttempt(a=>a+1);}}>Retry</button></>:<p>Opening workspace…</p>}</main>;
  if(!user)return <Login signedIn={u=>{location.hash='projects';setUser(u);}}/>;
  return <Home key={user.id} user={user} logout={()=>{location.hash='login';setUser(null);}}/>;
}
createRoot(document.getElementById('root')!).render(<App/>);
