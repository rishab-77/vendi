// @vitest-environment jsdom
import {afterEach,it,expect,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {InviteTeam,Invitations} from './Invitations';

afterEach(()=>{cleanup();vi.unstubAllGlobals()});
const org={id:'team',name:'Vendi'};
const invite={id:'inv',email:'dev@example.com',expiresAt:'2030-01-01',role:'ADMIN',org};

it.each(['MEMBER','ADMIN'])('creates and cancels a %s invitation',async role=>{
  let pending=false;
  const fetch=vi.fn(async(_path:string,options:RequestInit)=>{
    if(options.method==='POST'){pending=true;return Response.json({})}
    if(options.method==='DELETE'){pending=false;return new Response(null,{status:204})}
    return Response.json(pending?[{...invite,role}]:[]);
  });
  vi.stubGlobal('fetch',fetch);
  render(<InviteTeam org={org}/>);
  fireEvent.change(screen.getByLabelText('GitHub email'),{target:{value:'Dev@example.com'}});
  if(role==='ADMIN'){
    fireEvent.change(screen.getByRole('combobox'),{target:{value:role}});
    screen.getByText(/Full workspace admin/);
  }
  fireEvent.click(screen.getByText('Invite teammate'));
  await screen.findByText(invite.email);
  expect(fetch).toHaveBeenCalledWith('/api/orgs/team/invites',expect.objectContaining({method:'POST',body:JSON.stringify({email:invite.email,role})}));
  fireEvent.click(screen.getByText('Cancel invitation'));
  await waitFor(()=>expect(screen.queryByText(invite.email)).toBeNull());
  expect(fetch).toHaveBeenCalledWith('/api/orgs/team/invites/inv',expect.objectContaining({method:'DELETE'}));
});
it('joins the invited workspace and refreshes access',async()=>{
  const joined=vi.fn();
  const fetch=vi.fn(async(_path:string,options:RequestInit)=>Response.json(options.method==='POST'?{}:[invite]));
  vi.stubGlobal('fetch',fetch);
  render(<Invitations joined={joined}/>);
  fireEvent.click(await screen.findByText('Accept invitation'));
  await screen.findByText('You joined Vendi.');
  expect(joined).toHaveBeenCalledOnce();
  expect(fetch).toHaveBeenCalledWith('/api/invites/accept',expect.objectContaining({method:'POST',body:'{"id":"inv"}'}));
});
