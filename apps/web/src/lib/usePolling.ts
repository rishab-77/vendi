import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export function usePolling(fn:(signal:AbortSignal)=>Promise<void>, ms:number, enabled=true, revision=0) {
  const latest = useRef(fn);
  const [error,setError] = useState<unknown>(null);
  useLayoutEffect(()=>{latest.current=fn;},[fn]);
  useEffect(()=>{
    if (!enabled) return;
    let closed=false, failures=0;
    let timer:ReturnType<typeof setTimeout>|undefined;
    let active:AbortController|undefined;
    async function tick() {
      if (closed || document.hidden || active) return;
      const call=new AbortController(); active=call;
      try {
        await latest.current(call.signal);
        if (!call.signal.aborted) { failures=0; setError(null); }
      } catch (err) {
        if (!call.signal.aborted) { failures++; setError(err); }
      } finally {
        if (active===call) {
          active=undefined;
          if (!closed && !document.hidden) timer=setTimeout(tick,Math.min(ms*2**Math.min(4,failures),30000));
        }
      }
    }
    function pause() {clearTimeout(timer);active?.abort();active=undefined;}
    function visibility() {pause(); if (!document.hidden) void tick();}
    document.addEventListener('visibilitychange',visibility);
    void tick();
    return ()=>{closed=true;pause();document.removeEventListener('visibilitychange',visibility);};
  },[enabled,ms,revision]);
  return error;
}
