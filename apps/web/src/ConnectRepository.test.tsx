// @vitest-environment jsdom
import {it,expect,vi} from 'vitest';
import {render,fireEvent,screen,cleanup} from '@testing-library/react';
import {ConnectRepository} from './main';
it('adds the selected repository using its actual default branch and refreshes projects',async()=>{
 const refresh=vi.fn();
 const repo={id:1,fullName:'team/demo',url:'https://github.com/team/demo',defaultBranch:'trunk',private:true};
 const fetch=vi.fn(async(path:string,_options:RequestInit)=>Response.json(path.endsWith('/repos')?[repo]:{}));
 vi.stubGlobal('fetch',fetch);
 try{
  render(<ConnectRepository group={{id:'org',name:'Team',role:'ADMIN',projects:[]}} refresh={refresh}/>);
  fireEvent.click(screen.getByText('Connect repository'));
  await screen.findByText(/team\/demo · Private/);
  fireEvent.change(screen.getByRole('combobox'),{target:{value:repo.fullName}});
  fireEvent.click(screen.getByText('Add project'));
  await screen.findByText(/connected. Choose Edit/);
  const [path,options]=fetch.mock.calls[1];
  expect(path).toBe('/api/orgs/org/projects');
  expect(options.method).toBe('POST');
  expect(JSON.parse(String(options.body))).toMatchObject({defaultBranch:'trunk',githubRepoFullName:repo.fullName,previewPort:5173});
  expect(refresh).toHaveBeenCalledOnce();
 }finally{cleanup();vi.unstubAllGlobals()}
});
