import {friendly} from './lib/api';

export function SyncNotice({workspace,session,action,retry,dismiss}:{
  workspace?:unknown;session?:unknown;action?:string;retry:()=>void;dismiss?:()=>void
}){
  if(!workspace&&!session&&!action)return null;
  const scope=workspace&&session?'Workspace and session':workspace?'Workspace':'Session';
  const messages=[...new Set([action,...[workspace,session].filter(Boolean).map(friendly)].filter(Boolean))];
  return <div className="syncNotice" role="alert">
    <div><strong>{workspace||session?scope+' updates interrupted':'Action incomplete'}</strong>
      {messages.map(m=><div key={m}>{m}</div>)}
      {!!(workspace||session)&&<small>Showing the last available data. Vendi will retry automatically.</small>}
    </div>
    {workspace||session?<button className="quiet" onClick={retry}>Retry now</button>:
      dismiss&&<button className="quiet" onClick={dismiss}>Dismiss</button>}
  </div>
}
