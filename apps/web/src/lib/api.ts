import type { Role, Verdict, ShipMode } from '@vendi/shared';

export type User = { id:string; email:string };
export type Org = { id:string; name:string };
export type State = 'STARTING'|'RUNNING'|'STOPPING'|'COMPLETED'|'ERRORED'|'TIMED_OUT';
export type Project = { id:string; name:string; githubRepoFullName:string; otherPeople:number; retries?:{sessionId:string;mode:ShipMode}[]; current:{id:string;status:State}|null };
export type Workspace = {role:Role; projects:Project[]};
export type Session = {id:string; projectId:string; userId:string; status:State; busy?:boolean; statusText?:string;
  previewUrl?:string; verdict?:{verdict:Verdict; summary:string; risks:string[]}; outcome?:string; prUrl?:string; errorMessage?:string};
export type Message = {id:string; role:'USER'|'ASSISTANT'|'SYSTEM'; content:string; createdAt:string};
const generic = 'Something went wrong. Try again.';
export class ApiError extends Error {
  constructor(public status:number, message:string) { super(message); }
}
export const friendly = (e:unknown) => e instanceof ApiError ? e.message : generic;
async function request<T>(path:string, method='GET', body?:unknown, signal?:AbortSignal):Promise<T> {
  let response:Response;
  try {
    response = await fetch('/api'+path,{method,signal,credentials:'same-origin',
      headers:body === undefined ? undefined : {'Content-Type':'application/json'},
      body:body === undefined ? undefined : JSON.stringify(body)});
  } catch (error) {
    if (signal?.aborted) throw error;
    console.warn('Vendi request could not reach the server',method);
    throw new ApiError(0,generic);
  }
  const value = response.status === 204 ? undefined : await response.json().catch(() => undefined);
  if (!response.ok) {
    if (response.status===401) window.dispatchEvent(new Event('vendi:login'));
    console.warn('Vendi request failed', method, response.status);
    const message = typeof value?.error === 'string' ? value.error : '';
    const safe = message.length<=350 && !/[\r\n{}<>]|\bat\s+\S+\s*\(/.test(message);
    throw new ApiError(response.status,safe && message ? message.replace(/\b[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\b/gi,'').replace(/ +/g,' ') : generic);
  }
  return value as T;
}
const part = encodeURIComponent;
const session = (id:string) => '/sessions/'+part(id);
export const api = {
  me:(s?:AbortSignal)=>request<User>('/auth/me','GET',undefined,s),
  login:(email:string)=>request<User>('/auth/dev-login','POST',{email}),
  logout:()=>request<void>('/auth/logout','POST'),
  orgs:(s:AbortSignal)=>request<Org[]>('/orgs','GET',undefined,s),
  workspace:(id:string,s:AbortSignal)=>request<Workspace>('/orgs/'+part(id)+'/workspace','GET',undefined,s),
  modelKey:(key:string)=>request<void>('/users/api-key','PUT',{key}),
  githubToken:(token:string)=>request<void>('/github/token','PUT',{token}),
  start:(projectId:string)=>request<Session>('/sessions','POST',{projectId}),
  session:(id:string,s?:AbortSignal)=>request<Session>(session(id),'GET',undefined,s),
  messages:(id:string,after:string,s:AbortSignal)=>request<Message[]>(session(id)+'/messages'+(after?'?after='+part(after):''),'GET',undefined,s),
  send:(id:string,content:string)=>request<{id:string}>(session(id)+'/messages','POST',{content}),
  publish:(id:string,mode:ShipMode)=>request<unknown>(session(id)+'/publish','POST',{mode}),
  discard:(id:string)=>request<unknown>(session(id)+'/discard','POST')
};
