import {useEffect,useState} from 'react';
import {request,friendly} from './lib/api';
type Item={id:string,prUrl:string,user:{email:string},project:{name:string}};
type Detail={title:string,sha:string,status:string,quality:string,approved:boolean,eligible:boolean,check?:string,files:{name:string,patch?:string}[]};
export function Reviews({org}:{org:string}){
 const base='/orgs/'+encodeURIComponent(org)+'/reviews';
 const [items,setItems]=useState<Item[]>(),[item,select]=useState<Item>(),[detail,show]=useState<Detail>(),[note,write]=useState(''),[error,fail]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{const c=new AbortController();request<Item[]>(base,'GET',undefined,c.signal).then(setItems).catch(e=>{if(!c.signal.aborted)fail(friendly(e))});return()=>c.abort()},[base]);
 async function load(i:Item,action?:string){
  if(busy)return;
  if(action==='merge'&&!window.confirm('Merge this reviewed revision into main?'))return;
  select(i);show(undefined);fail('');setBusy(true);
  const path=base+'/'+i.id;
  try{
   if(action)await request(path,'POST',{action,sha:detail?.sha,note});
   write('');show(await request<Detail>(path));
  }catch(e){fail(friendly(e))}finally{setBusy(false)}
 }
 return <section className="desk"><div><h3>Pull requests</h3>{items?.length===0&&<p>No requests yet.</p>}
 {items?.map(i=><button className="ticket" aria-pressed={item===i} disabled={busy} key={i.id} onClick={()=>void load(i)}>{i.project.name} · #{i.prUrl.split('/').pop()}<small>{i.user.email}</small></button>)}</div>
 <article className="card">{error&&<p role="alert">{error}</p>}{busy&&<p role="status">Checking GitHub…</p>}
 {!item&&<p>Select a request to inspect its changes and quality checks.</p>}
 {item&&<div className="row"><a href={item.prUrl} target="_blank" rel="noreferrer">Full review on GitHub ↗</a><button className="quiet" disabled={busy} onClick={()=>void load(item)}>Refresh</button></div>}
 {item&&detail&&<><h2>{detail.title}</h2><p>{detail.status} · {detail.sha.slice(0,8)} · {detail.files.length} files</p>
 <div className="checks"><strong>SonarQube · {detail.quality}</strong> {detail.check&&<a href={detail.check}>View run</a>}<p>{detail.approved?'You approved this revision':'Awaiting your approval'}</p></div>
 {detail.files.map(f=><details open key={f.name}><summary>{f.name}</summary><pre>{f.patch?.split('\n').map((line,n)=><span key={n} className={line.startsWith('+')?'add':line.startsWith('-')?'remove':''}>{line+'\n'}</span>)??'Open GitHub to inspect this file.'}</pre></details>)}
 {detail.eligible?<><label>Review feedback<textarea value={note} onChange={e=>write(e.target.value)} placeholder="Explain any changes you need"/></label><div className="actions">
 <button className="quiet" disabled={!note.trim()} onClick={()=>void load(item,'changes')}>Request changes</button>
 <button disabled={detail.approved} onClick={()=>void load(item,'approve')}>Approve revision</button>
 <button disabled={!detail.approved||detail.quality!=='success'} onClick={()=>void load(item,'merge')}>Merge into main</button></div></>:<p>This request is closed, a draft, or needs a different reviewer.</p>}</>}
 </article></section>
}
