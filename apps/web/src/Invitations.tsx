import {useState,type FormEvent} from 'react';
import {friendly,request,type Org} from './lib/api';
import {usePolling} from './lib/usePolling';
import './invitations.css';

type Invite={id:string;role:'ADMIN'|'MEMBER';expiresAt:string};
type Incoming=Invite & {org:{name:string}};
type Pending=Invite & {email:string};
const roleName=(role:Invite['role'])=>role==='ADMIN'?'Developer (admin)':'Member';
const expiry=(date:string)=>new Date(date).toLocaleDateString(undefined,{month:'short',day:'numeric'});

function useInvites<T>(url:string){
  const [items,setItems]=useState<T[]>([]);
  const [revision,reload]=useState(0);
  const error=usePolling(async signal=>{
    const list=await request<T[]>(url,'GET',undefined,signal);
    if(!signal.aborted)setItems(list);
  },15000,true,revision);
  return {items,error,refresh:()=>reload(n=>n+1)};
}

export function InviteTeam({org}:{org:Org}){
  const url='/orgs/'+encodeURIComponent(org.id)+'/invites';
  const {items,error,refresh}=useInvites<Pending>(url);
  const [email,setEmail]=useState('');
  const [role,setRole]=useState<Invite['role']>('MEMBER');
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [problem,setProblem]=useState('');
  async function change(item?:Pending){
    if(busy)return;
    setBusy(true);setNotice('');setProblem('');
    try{
      if(item){
        await request(url+'/'+encodeURIComponent(item.id),'DELETE');
        setNotice('Invitation cancelled.');
      }else{
        await request(url,'POST',{email:email.trim().toLowerCase(),role});
        setNotice('Invitation ready. Ask your teammate to sign in and open Projects within seven days.');
        setEmail('');setRole('MEMBER');
      }
      refresh();
    }catch(e){setProblem(friendly(e))}finally{setBusy(false)}
  }
  function submit(event:FormEvent){event.preventDefault();void change()}
  return <section className="card team-invite">
    <small className="eyebrow">{org.name}</small><h2>Invite a teammate</h2>
    <p>Use the email shown in their Vendi account. Invitations appear in Projects. No email is sent.</p>
    <form onSubmit={submit}>
      <label>GitHub email<input type="email" autoComplete="off" placeholder="teammate@example.com" required disabled={busy} value={email} onChange={e=>setEmail(e.target.value)}/></label>
      <label>Workspace role<select value={role} disabled={busy} onChange={e=>setRole(e.target.value==='ADMIN'?'ADMIN':'MEMBER')}>
        <option value="MEMBER">Member</option><option value="ADMIN">Developer (admin)</option>
      </select></label>
      <button disabled={busy||!email.trim()}>Invite teammate</button>
    </form>
    <p>{role==='ADMIN'?'Full workspace admin access, including managing teammates and projects. GitHub permissions are required to merge.':'Members can edit projects and submit changes for review.'}</p>
    {notice&&<p role="status">{notice}</p>}
    {problem&&<p role="alert">{problem}</p>}
    {error!=null&&<p role="alert">Could not refresh pending invitations. <button className="quiet" onClick={refresh}>Retry</button></p>}
    {items.length>0&&<h3>Pending invitations</h3>}
    {items.map(i=><div className="team-row" key={i.id}><div><strong>{i.email}</strong><p>{roleName(i.role)} · Expires {expiry(i.expiresAt)}</p></div>
      <button className="quiet" disabled={busy} onClick={()=>void change(i)}>Cancel invitation</button></div>)}
  </section>
}

export function Invitations({joined}:{joined:()=>void}){
  const {items,error,refresh}=useInvites<Incoming>('/invites');
  const [busy,setBusy]=useState('');
  const [problem,fail]=useState('');
  const [notice,notify]=useState('');
  async function accept(item:Incoming){
    if(busy)return;
    setBusy(item.id);fail('');notify('');
    try{
      await request('/invites/accept','POST',{id:item.id});
      notify('You joined '+item.org.name+'.');joined();
    }catch(e){fail(friendly(e))}finally{setBusy('');refresh()}
  }
  if(!items.length&&!problem&&!notice&&!error)return null;
  return <section className="card team-invite">
    <h2>Workspace invitations</h2>
    {items.map(i=><div className="team-row" key={i.id}>
      <div><strong>{i.org.name}</strong><p>{roleName(i.role)} · Expires {expiry(i.expiresAt)}</p></div>
      <button disabled={!!busy} onClick={()=>void accept(i)}>{busy===i.id?'Joining…':'Accept invitation'}</button>
    </div>)}
    {notice&&<p role="status">{notice}</p>}
    {problem&&<p role="alert">{problem}</p>}
    {error!=null&&<p role="alert">Could not load invitations. <button className="quiet" onClick={refresh}>Retry</button></p>}
  </section>
}
