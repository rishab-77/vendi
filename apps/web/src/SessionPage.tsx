import {useEffect,useRef,useState,type FormEvent} from 'react';
import type {Role,ShipMode} from '@vendi/shared';
import {api,ApiError,friendly,type User,type Project,type Message,type Session} from './lib/api';
import {banners,decision,external,mayResume,terminal} from './lib/presentation';
import {usePolling} from './lib/usePolling';

type Action=ShipMode|'discard';
const labels:Record<Action,string>={pr:'Create a PR',main:'Publish to main',discard:'Discard'};
function Confirm({action,close,accept}:{action:Action;close:()=>void;accept:()=>void}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const d=ref.current!;d.showModal();return()=>d.close();},[]);
  return <dialog ref={ref} aria-labelledby="confirm-title" onCancel={close}><h2 id="confirm-title">{labels[action]}?</h2>
    <p>{action==='discard'?'Close the sandbox and discard its changes.':action==='main'?'Vendi will request a squash merge into the configured target branch.':'Vendi will verify the changes and open a pull request for review.'}</p>
    <div className="row"><button autoFocus className="quiet" onClick={close}>Cancel</button><button onClick={accept}>{labels[action]}</button></div></dialog>;
}
export function SessionPage({id,user,role,project}:{id:string;user:User;role:Role;project:Project}){
  const [s,setSession]=useState<Session>(),[messages,setMessages]=useState<Message[]>([]);
  const [draft,setDraft]=useState(''),[notice,setNotice]=useState(''),[posting,setPosting]=useState(false);
  const [pending,setPending]=useState<{content:string;id?:string;offset:number}|null>(null);
  const [confirm,setConfirm]=useState<Action|null>(null),[publishing,setPublishing]=useState(false);
  const [generation,setGeneration]=useState(0),[refresh,setRefresh]=useState(0);
  const cursor=useRef(''),loaded=useRef(false),mutation=useRef(false),alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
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
  },s?.busy||pending||posting||refresh?1500:5000,!done&&!publishing);
  useEffect(()=>{
    if(pending?.id&&messages.some(m=>m.id===pending.id))setPending(null);
    if(refresh&&s&&!s.busy&&!pending)setRefresh(0);
  },[messages,pending,refresh,s]);
  const busy=!!s?.busy||posting||publishing||!!pending;
  const locked=s?.status!=='RUNNING'||busy;
  const retryMode=project.retries?.find(retry=>retry.sessionId===id)?.mode;
  const retryAllowed=(action:Action)=>mayResume(s?.status,retryMode,action,busy,role);
  async function send(e?:FormEvent){
    e?.preventDefault();const content=draft.trim();if(!content||locked||mutation.current)return;
    mutation.current=true;setPosting(true);setDraft('');setNotice('');
    setPending({content,offset:messages.length});
    try{const result=await api.send(id,content);if(alive.current){setPending(p=>p&&({...p,id:result.id}));setRefresh(1);}}
    catch(err){if(alive.current){setPending(null);setDraft(content);setNotice(err instanceof ApiError&&err.status===409?'A turn is already running. Try again when it finishes.':friendly(err));}}
    finally{mutation.current=false;if(alive.current)setPosting(false);}
  }
  async function release(action:Action){
    setConfirm(null);if((locked&&!retryAllowed(action))||mutation.current)return;mutation.current=true;setPublishing(true);setNotice('');
    try{
      if(action==='discard')await api.discard(id);else await api.publish(id,action);
      const result=await api.session(id);if(alive.current)setSession(result);
    }catch(err){if(alive.current)setNotice(friendly(err));}
    finally{mutation.current=false;if(alive.current)setPublishing(false);}
  }
  const verdict=s?.verdict?.verdict||'nothing_changed',banner=banners[verdict];
  const preview=external(s?.previewUrl,'preview'),pr=external(s?.prUrl,'pr');
  const status=publishing?'Finishing session…':s?.busy?(s.statusText||'Working on your request…'):posting?'Sending…':'';
  const displayPending=pending&&!messages.slice(pending.offset).some(m=>pending.id?m.id===pending.id:m.role==='USER'&&m.content===pending.content);
  return <main><a href="#projects">← Back to projects</a><h1>{project.name}</h1>
   {!!project.otherPeople&&!done&&<p>{project.otherPeople} other {project.otherPeople===1?'person is':'people are'} working on this project right now.</p>}
   {(notice||pollError)?<p role="alert">{notice||friendly(pollError)}</p>:null}
   {done?<section className="card"><h2>{s?.status==='TIMED_OUT'?'Session timed out':s?.status==='ERRORED'?'Session ended with an error':s?.outcome==='DISCARDED'?'Changes discarded':s?.outcome==='PR_CREATED'?'Pull request created':s?.outcome==='COMMITTED_TO_MAIN'?'Changes published':'Session completed'}</h2>
     {(s?.status==='ERRORED'||s?.status==='TIMED_OUT')&&<p>Return to projects to start a fresh session.</p>}
     {pr&&<a href={pr} target="_blank" rel="noreferrer">View pull request on GitHub</a>}<p><a className="button" href="#projects">Back to projects</a></p></section>:
     <div className="session"><section className="panel"><h2>Chat</h2>
      <div className="messages" role="log" aria-label="Session messages" aria-live="polite">
      {messages.map(m=><article key={m.id} className={m.role==='USER'?'mine':''}><strong>{m.role==='USER'?'User':m.role==='ASSISTANT'?'Vendi':'Session'}</strong><p>{m.content}</p></article>)}
      {displayPending&&<article className="mine"><strong>User</strong><p>{pending.content}</p></article>}</div>
      <p role="status" aria-live="polite">{status}</p>
      <form onSubmit={send}><label>Message<textarea maxLength={4000} rows={3} value={draft} onChange={e=>setDraft(e.target.value)}
        onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&e.nativeEvent.keyCode!==229){e.preventDefault();void send();}}}/></label>
      <button disabled={locked||!draft.trim()}>Send</button></form>
      {banner&&<aside className={'verdict '+verdict}><strong><span aria-hidden="true">{banner.icon} </span>{banner.text}</strong>
        {!!s?.verdict?.risks.length&&<ul>{s.verdict.risks.map((risk,i)=><li key={i}>{risk}</li>)}</ul>}</aside>}
      <div className="actions">{(['pr','main'] as const).map(mode=>{const retry=retryAllowed(mode);const d=retry?{ok:true as const}:decision(verdict,mode,role,locked);return <div key={mode}><button disabled={!d.ok} aria-describedby={!d.ok?'reason-'+mode:undefined} onClick={()=>setConfirm(mode)}>{retry?(mode==='pr'?'Retry creating PR':'Retry publishing to main'):labels[mode]}</button>
        {!d.ok&&<small id={'reason-'+mode}>{d.reason}</small>}</div>;})}
        {(s?.userId===user.id||role==='ADMIN')&&<button className="quiet" disabled={locked} onClick={()=>setConfirm('discard')}>Discard</button>}</div>
      </section><section className="panel"><div className="row"><h2>Preview</h2>{preview&&<a href={preview} target="_blank" rel="noreferrer">Open in new tab ↗</a>}</div>
      {preview?<iframe key={generation} title="Live project preview" sandbox="allow-scripts allow-same-origin allow-forms" src={preview}/>:<p role="status">{s?.status==='STARTING'?'Starting the preview…':'Waiting for the preview…'}</p>}</section></div>}
    {confirm&&<Confirm action={confirm} close={()=>setConfirm(null)} accept={()=>void release(confirm)}/>}
  </main>;
}
