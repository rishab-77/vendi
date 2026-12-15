// @vitest-environment jsdom
import {it,expect,vi} from 'vitest';
import {render,fireEvent,screen,cleanup} from '@testing-library/react';
import {Reviews} from './Reviews';
it('shows the diff and keeps merge disabled until the approved revision passes',async()=>{
 let quality='pending';
 vi.stubGlobal('fetch',async(path:string)=>Response.json(path.endsWith('/reviews')?
 [{id:'s',prUrl:'https://github.com/example/demo/pull/3',user:{email:'member@example.test'},project:{name:'Demo'}}]:
 {title:'Change heading',sha:'abcdef123',status:'open',quality,approved:true,eligible:true,files:[{name:'index.html',patch:'+Welcome'}]}));
 try{
  render(<Reviews org="team"/>);
  fireEvent.click(await screen.findByText(/Demo · #3/));
  await screen.findByText('+Welcome');
  expect((screen.getByText('Merge into main') as HTMLButtonElement).disabled).toBe(true);
  quality='success';
  fireEvent.click(screen.getByText('Refresh'));
  await screen.findByText('SonarQube · success');
  expect((screen.getByText('Merge into main') as HTMLButtonElement).disabled).toBe(false);
 }finally{cleanup();vi.unstubAllGlobals()}
});

it('offers the GitHub App when reviewer authorization is missing',async()=>{
 vi.stubGlobal('fetch',async(path:string)=>path.endsWith('/reviews')?
   Response.json([{id:'s',prUrl:'https://github.com/example/demo/pull/4',user:{email:'member@example.test'},project:{name:'Demo'}}]):
   Response.json({error:'Connect GitHub to review.'},{status:428}));
 try{
  render(<Reviews org="team"/>);
  fireEvent.click(await screen.findByText(/Demo · #4/));
  const button=await screen.findByRole('button',{name:'Connect GitHub for reviews'});
  expect(button.closest('form')?.getAttribute('action')).toBe('/api/auth/reviewer/start');
  expect(screen.queryByText('Merge into main')).toBeNull();
  expect(screen.getByText(/Full review on GitHub/)).toBeTruthy();
 }finally{cleanup();vi.unstubAllGlobals()}
});

it('opens a single merged PR with a final result and no review actions',async()=>{
 vi.stubGlobal('fetch',async(path:string)=>Response.json(path.endsWith('/reviews')?
 [{id:'s',prUrl:'https://github.com/example/demo/pull/4',user:{email:'member@example.test'},project:{name:'Demo'}}]:
 {title:'Change heading',sha:'abcdef123',status:'merged',mergedBy:'sam',quality:'success',approved:true,eligible:false,files:[]}));
 try{
  render(<Reviews org="team"/>);
  await screen.findByText(/Successfully merged into main/);
  expect(screen.getByText('SonarQube · success')).toBeTruthy();
  expect(screen.queryByText('Merge into main')).toBeNull();
  expect(screen.queryByText(/different reviewer/)).toBeNull();
 }finally{cleanup();vi.unstubAllGlobals()}
});
