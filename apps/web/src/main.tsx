import {Activity,Icon,Rail,ProjectSettings,Members,WorkspaceSettings} from './Workspace';
import {Invitations} from './Invitations';
import {Reviews} from './Reviews';
import {useEffect,useState,type FormEvent} from 'react';
import {request,api,ApiError,friendly,type User,type Org,type Workspace,type Project} from './lib/api';
import {usePolling} from './lib/usePolling';
import {SessionPage} from './SessionPage';
import './style.css';
import './studio.css';
import './workspace.css';
import './product.css';
import {SyncNotice} from './SyncNotice';

function GitHubLogin(){
  const [enabled,setEnabled]=useState<boolean|null>(null);
  const [offline,setOffline]=useState(false);
  useEffect(()=>{request<{enabled:boolean}>('/auth/github/status').then(r=>setEnabled(r.enabled)).catch(()=>setOffline(true));},[]);
  const reason=new URLSearchParams(location.search).get('signin');
  return <main className="login"><form method="get" action="/api/auth/github/start">
    <a className="brand" href="/">Vendi</a><h1>Open your workspace</h1>
    <p>Sign in with your team’s GitHub account. Vendi checks your identity and verified email. Repository access is managed separately.</p>
    {reason && <p role="alert">{reason==='access'?'This GitHub account needs workspace access. Contact the workspace owner.':'Sign-in could not finish. Check your verified GitHub email and try again.'}</p>}
    {enabled?<button type="submit">Continue with GitHub</button>:<p role="status">{offline?'Cannot reach the sign-in service. Please reload.':enabled===null?'Checking sign-in…':'Team sign-in is being configured.'}</p>}
    <a href="/#demo">Explore the demo without signing in →</a>
  </form></main>;
}
function NewWorkspace({created}:{created:()=>void}){
  const [name,setName]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  async function create(e:FormEvent){
    e.preventDefault();if(!name.trim()||busy)return;
    setBusy(true);setError('');
    try{await request('/orgs','POST',{name:name.trim(),slug:'team-'+crypto.randomUUID()});setName('');created();}
    catch(e){setError(friendly(e));}finally{setBusy(false);}
  }
  return <form className="card" onSubmit={create}><h2>Create a workspace</h2>
    <label>Team name<input required maxLength={120} value={name} placeholder="My team" onChange={e=>setName(e.target.value)}/></label>
    <button disabled={busy||!name.trim()}>{busy?'Creating…':'Create workspace'}</button>{error&&<p role="alert">{error}</p>}</form>;
}
function Login({signedIn}:{signedIn:(u:User)=>void}) {
  const [email,setEmail]=useState(''), [pending,setPending]=useState(false), [error,setError]=useState('');
  async function submit(e:FormEvent) {
    e.preventDefault();if(pending)return;setPending(true);setError('');
    try {signedIn(await api.login(email.trim()));} catch(e){setError(friendly(e));} finally {setPending(false);}
  }
  return <main className="login"><form onSubmit={submit}><span className="brand">Vendi</span><h1>Open your workspace</h1><p>Local development sign-in. Use your team’s demo email.</p><label>Email address<input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></label>
    <button disabled={pending}>{pending?'Signing in…':'Sign in'}</button><p role="alert">{error}</p></form></main>;
}
function Settings({groups,refresh}:{groups:Group[];refresh:()=>void}) {
  const [saved,status]=useState<boolean>(),[note,notify]=useState('');
  const [health,healthSet]=useState('');
  useEffect(()=>{request<{set:boolean}>('/users/api-key/status').then(r=>status(r.set)).catch(e=>notify(friendly(e)))},[]);
  async function remove(){
    if(!confirm('Remove your stored personal model key?'))return;
    try{await request('/users/api-key','DELETE');status(false)}catch(e){notify(friendly(e))}
  }
  async function check(){
    healthSet('Checking…');
    const probe=async(path:string)=>{try{return (await request<{ok:boolean}>(path)).ok?'Online':'Unavailable'}catch{return 'Unavailable'}};
    const [api,db]=await Promise.all([probe('/health'),probe('/health/db')]);
    healthSet('API · '+api+'   /   Database · '+db);
  }
  return <main><small className="eyebrow">Preferences</small><h1>Settings</h1>
  <div className="twocol"><div>
   {groups.some(g=>g.role==='ADMIN')&&<Secret kind="github"/>}
   <section className="card"><h3>Service health</h3><p>Test the production API and database connection.</p><button className="quiet" disabled={health==='Checking…'} onClick={check}>Run diagnostics</button><p role="status">{health}</p></section>
   <details className="card"><summary>Personal model key · {saved===undefined?'Status unknown':saved?'Saved':'Empty'}</summary>
   <Secret kind="model" saved={()=>status(true)}/>{saved&&<button className="quiet" onClick={remove}>Remove key</button>}{note&&<p role="alert">{note}</p>}</details>
  </div><div>{groups.filter(g=>g.role==='ADMIN').map(g=><WorkspaceSettings key={g.id} group={g} refresh={refresh}/>)}<NewWorkspace created={refresh}/></div></div></main>;
}
function Secret({kind,saved}:{kind:'model'|'github';saved?:()=>void}) {
  const [value,setValue]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
  async function save(e:FormEvent) {
    e.preventDefault();if(busy)return;setBusy(true);setStatus('');
    try {await (kind==='model'?api.modelKey(value.trim()):api.githubToken(value.trim()));setValue('');setStatus('Saved.');saved?.();}
    catch(e){setStatus(friendly(e));}finally{setBusy(false);}
  }
  const label=kind==='model'?'Model API key':'GitHub token';
  return <form className="card" onSubmit={save}><h3>{kind==='github'?'GitHub publishing':'Personal credentials'}</h3><label>{label}<input type="password" autoComplete="off" required value={value} onChange={e=>setValue(e.target.value)}/></label>
    <small>{kind==='model'?'Stores your personal key. The current agent uses the Gemini key configured on the server.':'Project owners use this token to connect repositories and publish pull requests. Reviewers can connect GitHub in the review queue.'}</small>
    <button disabled={busy||!value.trim()}>Save {label.toLowerCase()}</button><span role="status">{status}</span></form>;
}
type Group=Org & Workspace;
function Home({user,logout}:{user:User;logout:()=>void}) {
  const [query,search]=useState(''),[active,filter]=useState(false),[config,configure]=useState('');
  const [groups,setGroups]=useState<Group[]|null>(null);
  const [page,setPage]=useState(location.hash);
  const [opening,setOpening]=useState('');
  const [problem,setProblem]=useState<{project:string;text:string}|null>(null);
  const [logoutError,setLogoutError]=useState('');
  const [selection,setSelection]=useState<{id:string;project:string}|null>(()=> {
    try{return JSON.parse(sessionStorage.getItem('vendi-session-'+user.id)||'null');}catch{return null;}
  });
  useEffect(()=>{const update=()=>setPage(location.hash);window.addEventListener('hashchange',update);return()=>window.removeEventListener('hashchange',update);},[]);
  const [revision,retry]=useState(0);
  const pollError=usePolling(async signal=>{
    const orgs=await api.orgs(signal);
    const data=await Promise.all(orgs.map(async org=>({...org,...await api.workspace(org.id,signal)})));
    if(!signal.aborted)setGroups(data);
  },5000,true,revision);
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
  const inSession=page==='#session'&&!!(selection&&group&&project);
  const reconnect=()=>retry(n=>n+1);
  const all=groups?.flatMap(g=>g.projects)??[];
  const live=all.filter(p=>p.current).length;
  const match=(p:Project)=>(!active||p.current)&&(p.name+' '+p.githubRepoFullName).toLowerCase().includes(query.toLowerCase().trim());
  return <div className="shell"><Rail page={page} admin={!!admin} user={user} exit={async()=>{try{await api.logout();logout()}catch(e){setLogoutError(friendly(e))}}}/>
  <div className="surface">
    {!inSession&&<SyncNotice workspace={pollError} action={logoutError} retry={reconnect} dismiss={()=>setLogoutError('')}/>}
    {groups===null?<main role="status">{pollError?"Waiting for the workspace to reconnect…":"Loading workspace…"}</main>:page==='#reviews'&&admin?<main><small className="eyebrow">DEVELOPER WORKSPACE</small><h1>Review queue</h1><p>Inspect the diff, check SonarQube and approve the exact revision before merging.</p>{groups.filter(g=>g.role==='ADMIN').map(g=><section key={g.id}><h2>{g.name}</h2><Reviews org={g.id}/></section>)}</main>:page==='#settings'?<Settings groups={groups} refresh={reconnect}/>:
      page==='#activity'?<main><small className="eyebrow">Session history</small><h1>Activity</h1>{groups.length?groups.map(g=><Activity key={g.id} group={g}/>):<p>Join or create a workspace in Projects to see session history.</p>}</main>:
      page==='#team'?<main><small className="eyebrow">Workspace access</small><h1>Team</h1><Invitations joined={reconnect}/>{groups.map(g=><Members key={g.id} group={g} user={user}/>)}{!groups.length&&<NewWorkspace created={reconnect}/>}</main>:
      page==='#session'&&selection&&group&&project?<SessionPage workspaceError={pollError} parentNotice={logoutError} dismissParent={()=>setLogoutError('')} retryWorkspace={reconnect} key={selection.id} id={selection.id} user={user} role={group.role} project={project}/>:
      <main><div className="row"><div><small className="eyebrow">Workspace overview</small><h1>Projects</h1></div><a href="#demo" className="guide">Try the walkthrough ↗</a></div>
      <Invitations joined={reconnect}/>{!groups.length?<NewWorkspace created={reconnect}/>:<>
      <section className="summaryBand"><div><Icon name="projects"/><strong>{all.length}</strong>Connected projects</div>
      <div><Icon name="activity"/><strong>{live}</strong>Your active sessions</div>
      <div><Icon name="team"/><strong>{groups.length}</strong>Workspaces</div></section>
      <div className="toolbar"><input aria-label="Search projects" type="search" placeholder="Search projects or repositories…" value={query} onChange={e=>search(e.target.value)}/>
      <div className="segments"><button className="quiet" aria-pressed={!active} onClick={()=>filter(false)}>All projects</button><button className="quiet" aria-pressed={active} onClick={()=>filter(true)}>Active ({live})</button></div></div></>}
      {groups.map(g=><section className={'cluster'+(g.projects.filter(match).length===1?' solo':'')} key={g.id}><div className="row"><h2>{g.name} <span className="pill">{g.role==='ADMIN'?'Developer':'Member'}</span></h2>
      {g.role==='ADMIN'&&<ConnectRepository group={g} refresh={reconnect}/>}</div>
      {!g.projects.length?<div className="card"><h3>Your first project starts here</h3><p>{g.role==='ADMIN'?'Save a publishing token in Settings, then connect a trusted GitHub repository.':'Ask a workspace admin to connect a repository.'}</p></div>:!g.projects.some(match)&&<p>No matching projects.</p>}
      <div className="cards">{g.projects.filter(match).map(p=><article className="card repo" key={p.id}>
      <div className="row"><span className="tile"><Icon name="folder"/></span><span className={'pill '+(p.current?'running':'')}>{opening===p.id?'Starting':p.current?'Session active':p.otherPeople?'In use':'Available'}</span></div>
      <h3>{p.name}</h3><a href={'https://github.com/'+p.githubRepoFullName} target="_blank" rel="noreferrer">{p.githubRepoFullName} ↗</a>
      <div className="metadata"><Icon name="branch"/>{p.defaultBranch} · {p.maxSessionDurationMin} min limit · Port {p.previewPort}</div>
      {p.otherPeople>0&&<p>{people(p.otherPeople)}</p>}
      {problem?.project===p.id&&<p role="alert">{problem.text}</p>}
      <div className="row">{p.current?<button onClick={()=>enter(p.current!.id,p.id)}>Open session</button>:
      <button disabled={!!opening} onClick={()=>void start(p)}>{opening===p.id?'Starting sandbox…':problem?.project===p.id?'Retry start':'Edit project →'}</button>}
      {g.role==='ADMIN'&&<button className="quiet" onClick={()=>configure(p.id)}>Configure</button>}</div>
      {config===p.id&&<ProjectSettings group={g} project={p} refresh={reconnect} close={()=>configure('')}/>}
      {!!p.recent?.length&&<div className="recent">{p.recent.map(r=><a key={r.id} href={r.prUrl} target="_blank" rel="noreferrer">#{r.prUrl.split('/').pop()} · {r.outcome==='COMMITTED_TO_MAIN'?'Merged':'Review'} ↗</a>)}</div>}</article>)}</div>
      <Activity compact group={g}/></section>)}</main>}</div></div>;
}
export const people=(n:number)=>n+' other '+(n===1?'person is':'people are')+' working on this project right now.';
export function App(){
  const [user,setUser]=useState<User|null|undefined>(undefined),[error,setError]=useState(''),[attempt,setAttempt]=useState(0);
  useEffect(()=>{
    const ac=new AbortController();
    function reset(){setUser(null);setError('');location.hash='login';}
    window.addEventListener('vendi:login',reset);
    api.me(ac.signal).then(u=>{if(!ac.signal.aborted)setUser(u);}).catch(e=>{if(!ac.signal.aborted&&!(e instanceof ApiError&&e.status===401))setError(friendly(e));});
    return()=>{ac.abort();window.removeEventListener('vendi:login',reset);};
  },[attempt]);
  if(user===undefined)return <main>{error?<><p role="alert">{error}</p><button onClick={()=>{setError('');setAttempt(a=>a+1);}}>Retry</button></>:<p>Opening workspace…</p>}</main>;
  if(!user && !import.meta.env.DEV)return <GitHubLogin/>;
  if(!user)return <Login signedIn={u=>{location.hash='projects';setUser(u);}}/>;
  return <Home key={user.id} user={user} logout={()=>{location.hash='login';setUser(null);}}/>;
}

type Repository = {id:number;fullName:string;url:string;defaultBranch:string;private:boolean};

export function ConnectRepository({group,refresh}:{group:Group;refresh:()=>void}){
  const [repos,setRepos]=useState<Repository[]|null>(null);
  const [query,setQuery]=useState('');
  const [selected,select]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,fail]=useState('');
  const [notice,notify]=useState('');
  const available=repos?.filter(r=>!group.projects.some(p=>p.githubRepoFullName===r.fullName)
    &&r.fullName.toLowerCase().includes(query.trim().toLowerCase()));
  const repo=available?.find(r=>r.fullName===selected);

  async function load(){
    setBusy(true);fail('');notify('');select('');setQuery('');
    try{setRepos(await request<Repository[]>('/github/repos'))}
    catch(e){fail(friendly(e))}
    finally{setBusy(false)}
  }
  async function connect(){
    if(!repo||busy)return;
    setBusy(true);fail('');
    try{
      await request('/orgs/'+encodeURIComponent(group.id)+'/projects','POST',{
        name:repo.fullName.split('/')[1],githubRepoFullName:repo.fullName,
        githubRepoUrl:repo.url,defaultBranch:repo.defaultBranch,
        allowedFilePatterns:['index.html','src/**','README.md'],
        previewPort:5173,testCommand:'npm run build'
      });
      setRepos(null);notify(repo.fullName+' connected. Choose Edit project to start.');refresh();
    }catch(e){fail(friendly(e))}
    finally{setBusy(false)}
  }
  return <div className="connectRepo">
    {repos===null?<button disabled={busy} onClick={load}>{busy?'Loading repositories…':'Connect repository'}</button>:
      <section className="card" style={{maxWidth:560}}>
        <h3>Connect a GitHub repository</h3>
        <p>Choose a trusted Vite project to share with everyone in {group.name}. Your account will publish its pull requests.</p>
        <label>Search repositories<input type="search" value={query} disabled={busy} onChange={e=>{setQuery(e.target.value);select('')}}/></label>
        <label>Repository<select value={repo?.fullName??''} disabled={busy} onChange={e=>select(e.target.value)}>
          <option value="">Choose a repository</option>
          {available?.map(r=><option key={r.id} value={r.fullName}>{r.fullName}{r.private?' · Private':''}</option>)}
        </select></label>
        {!available?.length&&<p>No matching unconnected repositories. Check your search and GitHub token access.</p>}
        {repo&&<p>Branch <strong>{repo.defaultBranch}</strong> · Preview port 5173 · Check with npm run build. Editable files include index.html, README.md and files under src/.</p>}
        <button disabled={!repo||busy} onClick={connect}>{busy?'Connecting…':'Add project'}</button>{' '}
        <button disabled={busy} onClick={()=>{setRepos(null);fail('')}}>Cancel</button>
      </section>}
    {error&&<p role="alert">{error} <a href="#settings">Check settings</a></p>}
    {notice&&<p role="status">{notice}</p>}
  </div>
}
