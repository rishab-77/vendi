import { canShip, type Verdict, type Role, type ShipMode } from '@vendi/shared';
import type {State} from './api';
export const banners:Record<Verdict,{text:string;icon:string}|null> = {
 ready:{text:'Looks safe to publish.',icon:'✓'},
 needs_dev_review:{text:'A developer should look at this first.',icon:'!'},
 blocked:{text:"This touched areas your team doesn't allow.",icon:'⛔'},
 nothing_changed:null
};
export function decision(verdict:Verdict,mode:ShipMode,role:Role,locked:boolean) {
  return locked ? {ok:false as const,reason:'Wait for the current operation to finish.'} : canShip(verdict,mode,role);
}
export function mayResume(status:State|undefined, pending:ShipMode|undefined, action:ShipMode|'discard', busy:boolean, role:Role) {
  return status==='STOPPING' && !busy && pending===action && (action==='pr'||role==='ADMIN');
}
export const terminal=(s?:State)=>s==='COMPLETED'||s==='ERRORED'||s==='TIMED_OUT';
export function external(url:string|undefined,kind:'preview'|'pr') {
  if (!url) return undefined;
  try {
    const u=new URL(url);
    if(u.protocol==='https:' && !u.username && !u.password && (kind==='pr'?u.hostname==='github.com':u.hostname.endsWith('.e2b.app'))) return u.href;
  } catch { /* Unavailable link */ }
  return undefined;
}
