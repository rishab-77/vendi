import {useEffect,useRef,useState,type FormEvent} from 'react';
import type {Role,ShipMode} from '@vendi/shared';
import {api,request,friendly,type User,type Project,type Message,type Session} from './lib/api';
import {banners,decision,external,mayResume,terminal} from './lib/presentation';
import {SyncNotice} from './SyncNotice';
import {usePolling} from './lib/usePolling';

type Action=ShipMode|'discard'|'stop';
const labels:Record<Action,string>={stop:'Stop sandbox',pr:'Send for developer review',main:'Publish to main',discard:'Discard'};
function Confirm({action,close,accept}:{action:Action;close:()=>void;accept:()=>void}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const d=ref.current!;d.showModal();return()=>d.close();},[]);
  return <dialog ref={ref} aria-labelledby="confirm-title" onCancel={close}><h2 id="confirm-title">{labels[action]}?</h2>
    <p>{action==='stop'?'End this session without publishing. Unsaved changes will be lost.':action==='discard'?'Close the sandbox and discard its changes.':action==='main'?'Vendi will request a squash merge into the configured target branch.':'Vendi will verify the changes and open a pull request for review.'}</p>
    <div className="row"><button autoFocus className="quiet" onClick={close}>Cancel</button><button onClick={accept}>{labels[action]}</button></div></dialog>;
}
export function SessionPage({id,user,role,project,workspaceError,parentNotice,dismissParent,retryWorkspace}:{workspaceError?:unknown;parentNotice?:string;dismissParent?:()=>void;retryWorkspace?:()=>void;id:string;user:User;role:Role;project:Project}){
  const [s,setSession]=useState<Session>(),[messages,setMessages]=useState<Message[]>([]);
  const [draft,setDraft]=useState(''),[notice,setNotice]=useState(''),[posting,setPosting]=useState(false);
  const [pending,setPending]=useState<{content:string;id?:string;offset:number}|null>(null);
  const [confirm,setConfirm]=useState<Action|null>(null),[publishing,setPublishing]=useState(false);
  const [generation,setGeneration]=useState(0),[refresh,setRefresh]=useState(0);
  const cursor=useRef(''),loaded=useRef(false),mutation=useRef(false),alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  const [revision,retry]=useState(0),[mobile,setMobile]=useState(false);
  const follow=useRef(true);
  const done=terminal(s?.status);
  const pollError=usePolling(async signal=>{
    const session=await api.session(id,signal);
    let after=cursor.current;
    const batch:Message[]=[];
    for(;;){
      const page=await api.messages(id,after,signal);
      batch.push(...page);
      if(!page.length)break;
      after=page[page.length-1].id;
      if(page.length<100)break;
    }
    if(signal.aborted)return;
    if(batch.length){
      if(loaded.current&&batch.some(m=>m.role==='ASSISTANT'))setGeneration(n=>n+1);
      cursor.current=after;
      setMessages(prev=>{const seen=new Set(prev.map(m=>m.id));return [...prev,...batch.filter(m=>!seen.has(m.id))];});
    }
    loaded.current=true;setSession(session);
  },s?.busy||pending||posting||refresh?1500:5000,!done&&!publishing,revision);
  useEffect(()=>{
    if(pending?.id&&messages.some(m=>m.id===pending.id))setPending(null);
    if(refresh&&s&&!s.busy&&!pending)setRefresh(0);
  },[messages,pending,refresh,s]);
  const busy=!!s?.busy||posting||publishing||!!pending;
  const locked=s?.status!=='RUNNING'||busy||!!pollError;
  const retryMode=project.retries?.find(retry=>retry.sessionId===id)?.mode;
  const retryAllowed=(action:Action)=>action!=='stop'&&mayResume(s?.status,retryMode,action,busy,role);
  const log=useRef<HTMLDivElement>(null),input=useRef<HTMLTextAreaElement>(null);
  useEffect(()=>{if(follow.current&&log.current)log.current.scrollTop=messages.length||pending?log.current.scrollHeight:0},[messages,pending]);
  useEffect(()=>{const el=input.current;if(el){el.style.height='auto';el.style.height=Math.min(160,el.scrollHeight)+'px'}},[draft]);
  function describe(value:string){try{const v=JSON.parse(value);return v.kind==='readme'?'Draft README · '+v.notes:v.kind?v.from+' → '+v.to:value}catch{return value}}
  async function send(e?:FormEvent){
    e?.preventDefault();const content=draft.trim();if(!content||locked||mutation.current)return;
    follow.current=true;mutation.current=true;setPosting(true);setDraft('');setNotice('');
    setPending({content,offset:messages.length});
    try{const result=await api.send(id,content);if(alive.current){setPending(p=>p&&({...p,id:result.id}));setRefresh(1);}}
    catch(err){if(alive.current){setPending(null);setDraft(draft);setNotice(friendly(err));}}
    finally{mutation.current=false;if(alive.current)setPosting(false);}
  }
  async function release(action:Action){
    setConfirm(null);if((locked&&!retryAllowed(action))||mutation.current)return;mutation.current=true;setPublishing(true);setNotice('');
    try{
      if(action==='stop')await request('/sessions/'+id+'/stop','POST');else if(action==='discard')await api.discard(id);else await api.publish(id,action);
      const result=await api.session(id);if(alive.current)setSession(result);
    }catch(err){if(alive.current)setNotice(friendly(err));}
    finally{mutation.current=false;if(alive.current)setPublishing(false);}
  }
  const [inspect,toggle]=useState(false);
  const limit=Math.min(...[s?.expiresAt,s?.idleExpiresAt].filter(Boolean).map(t=>Date.parse(t!)));
  const verdict=s?.verdict?.verdict||'nothing_changed',banner=banners[verdict];
  const preview=external(s?.previewUrl,'preview'),pr=external(s?.prUrl,'pr');
  const status=publishing?'Finishing session…':s?.busy?(s.statusText||'Working on your request…'):posting||pending?'Sending…':'';
  const displayPending=pending&&!messages.slice(pending.offset).some(m=>pending.id?m.id===pending.id:m.role==='USER'&&m.content===pending.content);
  return <main className="editor"><div className="projectBar"><div><a href="#projects">← Projects</a><span className="divider"> / </span><span>{project.githubRepoFullName}</span><h1>{project.name}</h1></div>
    {!done&&<span className={'state '+(pollError||workspaceError?'stale':s?.status==='RUNNING'?'online':'')}>{pollError||workspaceError?'Reconnecting':s?.status==='RUNNING'?'Session active':s?.status==='STOPPING'?'Finishing session':'Connecting'}</span>}</div>
   {!done&&<><div className="toolsLine">
    <span>E2B sandbox</span><span>⑂ {project.defaultBranch||'main'}</span><span>{s?.verdict?.filesChanged?.length??0} files changed</span>
    <span>Tests · {s?.verdict?.tests||'Not run'}</span>
    {Number.isFinite(limit)&&<span>Expires {new Date(limit).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</span>}
    <button className="quiet" aria-expanded={inspect} onClick={()=>toggle(!inspect)}>{inspect?'Hide details':'Inspect session'}</button></div>
    {inspect&&<section className="card inspector"><div><h3>Sandbox</h3><code>{s?.branchName}</code><p>Base commit · {s?.baseSha?.slice(0,8)||'Preparing'}</p><small>Recorded tokens · {s?.totalTokensIn??0} in / {s?.totalTokensOut??0} out</small>
    {s?.userId===user.id&&<button className="quiet danger" disabled={locked} onClick={()=>setConfirm('stop')}>Stop sandbox</button>}</div>
    <div><h3>Project rules</h3><small>Editable paths</small>{project.allowedFilePatterns?.map(path=><code key={path}>{path} </code>)}<small>Test command</small><code>{project.testCommand||'None configured'}</code></div>
    <div><h3>Verification</h3><p>{s?.verdict?.summary||'Send a change to see verification results.'}</p>{s?.verdict?.filesChanged?.map(f=><div key={f}><code>{f}</code>{s?.verdict?.outOfScope?.includes(f)&&' · Outside project rules'}</div>)}</div></section>}</>}
   {!!project.otherPeople&&!done&&<p>{project.otherPeople} other {project.otherPeople===1?'person is':'people are'} working on this project right now.</p>}
   <SyncNotice workspace={workspaceError} session={!done ? pollError : undefined} action={notice||parentNotice} retry={()=>{retry(n=>n+1);retryWorkspace?.()}} dismiss={()=>{setNotice('');dismissParent?.()}}/>
   {done?<section className="card"><h2>{s?.status==='TIMED_OUT'?'Session timed out':s?.status==='ERRORED'?'Session ended with an error':s?.outcome==='DISCARDED'?'Changes discarded':s?.outcome==='PR_CREATED'?'Pull request created':s?.outcome==='COMMITTED_TO_MAIN'?'Changes published':'Session completed'}</h2>
     {(s?.status==='ERRORED'||s?.status==='TIMED_OUT')&&<p>Return to projects to start a fresh session.</p>}
     {pr&&<a href={pr} target="_blank" rel="noreferrer">View pull request on GitHub</a>}<p><a className="button" href="#projects">Back to projects</a></p></section>:
     <div className="session studio"><section className="panel conversation"><div className="studioTitle"><h2>Change request</h2></div>
      <div ref={log} onScroll={e=>{const el=e.currentTarget;follow.current=el.scrollHeight-el.clientHeight-el.scrollTop<60}} className="messages" role="log" aria-label="Session messages" aria-live="polite">
      {!messages.length&&!pending&&<div className="starter"><h3>What should we build?</h3><p>Describe a change. You can refine it here before sending it for review.</p>
      {['Set the homepage heading to Welcome to Vendi','Add a dark mode toggle that remembers my choice','Add a responsive FAQ with expandable answers','Draft README: Explain how to install, start and test this project'].map(example=><button key={example} type="button" className="quiet suggestion" onClick={()=>{setDraft(example);input.current?.focus()}}>{example}</button>)}</div>}
      {messages.map(m=><article key={m.id} className={m.role==='USER'?'mine':''}><strong>{m.role==='USER'?'You':m.role==='ASSISTANT'?'Vendi':'Session'}</strong><p>{describe(m.content)}</p></article>)}
      {displayPending&&<article className="mine"><strong>You</strong><p>{describe(pending.content)}</p></article>}</div>
      <div className="progress" role="status">{status}</div>
      <form className="composer" onSubmit={send}>
        <textarea ref={input} aria-label="Describe your change" rows={2} maxLength={4000} value={draft} disabled={posting}
          placeholder="Describe a change or ask for a new feature…"
          onChange={e=>setDraft(e.target.value)}
          onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&e.keyCode!==229){e.preventDefault();void send()}}}/>
        <div className="row"><small>Shift + Enter for a new line</small>
        <button aria-label="Send change" title="Send change (Enter)" disabled={locked||!draft.trim()}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20V4m-7 7 7-7 7 7"/></svg></button></div>
      </form>
      <small className="privacy">Gemini may receive chat and editable code. Keep secrets out.</small>
      {banner&&<aside className={'verdict '+verdict}>{verdict==='needs_dev_review'?'Developer review required':banner.text}
        {s?.verdict?.risks.filter(r=>!r.startsWith('A developer must review')).map((risk,i)=><div key={i}>{risk}</div>)}</aside>}
      <div className="actions">{(['pr'] as const).map(mode=>{const retry=retryAllowed(mode);const d=retry?{ok:true as const}:decision(verdict,mode,role,locked);return <div key={mode}><button disabled={!d.ok} aria-describedby={!d.ok?'reason-'+mode:undefined} onClick={()=>setConfirm(mode)}>{retry?(mode==='pr'?'Retry creating PR':'Retry publishing to main'):labels[mode]}</button>
        {!d.ok&&<small id={'reason-'+mode}>{d.reason}</small>}</div>;})}
        {(s?.userId===user.id||role==='ADMIN')&&<button className="quiet" disabled={locked} onClick={()=>setConfirm('discard')}>Discard</button>}</div>
      </section><section className="panel canvas"><div className="previewBar"><h2>Live preview</h2>
       <div className="viewModes" role="group" aria-label="Preview width"><button className="quiet" aria-pressed={!mobile} onClick={()=>setMobile(false)}>Desktop</button><button className="quiet" aria-pressed={mobile} onClick={()=>setMobile(true)}>Mobile</button></div>
       <div className="previewTools"><button className="quiet" disabled={!preview} title="Reload preview" aria-label="Reload preview" onClick={()=>setGeneration(n=>n+1)}>↻</button>{preview&&<a href={preview} target="_blank" rel="noreferrer">Open ↗</a>}</div></div><div className={mobile?'frame phone':'frame'}>
      {preview?<iframe key={generation} title="Live project preview" referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-forms" src={preview}/>:<p role="status">{s?.status==='STARTING'?'Starting the preview…':'Waiting for the preview…'}</p>}</div></section></div>}
    {confirm&&<Confirm action={confirm} close={()=>setConfirm(null)} accept={()=>void release(confirm)}/>}
  </main>;
}
