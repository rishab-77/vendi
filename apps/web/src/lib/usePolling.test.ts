// @vitest-environment jsdom
import { act,cleanup,renderHook } from '@testing-library/react';
import {afterEach,beforeEach,it,expect,vi} from 'vitest';
import {usePolling} from './usePolling';
let hidden=false;
beforeEach(()=>{vi.useFakeTimers();hidden=false;vi.spyOn(document,'hidden','get').mockImplementation(()=>hidden);});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.useRealTimers();});
it('aborts an in-flight poll on unmount and schedules no further requests',async()=>{
  const fn=vi.fn((_signal:AbortSignal)=>new Promise<void>(()=>{}));
  const hook=renderHook(()=>usePolling(fn,1500,true));const signal=fn.mock.calls[0][0];
  hook.unmount();expect(signal.aborted).toBe(true);
  await vi.advanceTimersByTimeAsync(10000);expect(fn).toHaveBeenCalledTimes(1);
});
it('pauses when hidden and resumes immediately with the newest callback',async()=>{
  const first=vi.fn(async()=>{}), next=vi.fn(async()=>{});
  const hook=renderHook(({fn})=>usePolling(fn,1500,true),{initialProps:{fn:first}});
  await act(async()=>{hidden=true;document.dispatchEvent(new Event('visibilitychange'));});
  hook.rerender({fn:next});await act(()=>vi.advanceTimersByTimeAsync(10000));
  expect(next).not.toHaveBeenCalled();
  await act(async()=>{hidden=false;document.dispatchEvent(new Event('visibilitychange'));});
  expect(next).toHaveBeenCalledTimes(1);
});
it('backs off on failure and returns to normal after success',async()=>{
  const fn=vi.fn(async()=>{}).mockRejectedValueOnce(new Error('offline'));
  renderHook(()=>usePolling(fn,1500,true));await act(async()=>{});
  await act(()=>vi.advanceTimersByTimeAsync(2999));expect(fn).toHaveBeenCalledTimes(1);
  await act(()=>vi.advanceTimersByTimeAsync(1));expect(fn).toHaveBeenCalledTimes(2);
  await act(()=>vi.advanceTimersByTimeAsync(1500));expect(fn).toHaveBeenCalledTimes(3);
});
