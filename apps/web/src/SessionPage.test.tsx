// @vitest-environment jsdom
import {test,expect,vi} from 'vitest';
import {render,screen,fireEvent,waitFor,cleanup} from '@testing-library/react';
import {SessionPage} from './SessionPage';
import {api} from './lib/api';
test('one composer sends plain language, preserves Shift+Enter and avoids duplicate requests',async()=>{
 vi.spyOn(api,'session').mockResolvedValue({id:'s',projectId:'p',userId:'u',status:'RUNNING'});
 vi.spyOn(api,'messages').mockResolvedValue([]);
 const send=vi.spyOn(api,'send').mockResolvedValue({id:'m'});
 try{
  render(<SessionPage id="s" user={{id:'u',email:'u@example.test'}} role="MEMBER" project={{id:'p',name:'Demo',githubRepoFullName:'demo/project',otherPeople:0,current:null}}/>);
  const input=screen.getByRole('textbox');
  expect(screen.queryByRole('combobox')).toBeNull();
  fireEvent.change(input,{target:{value:'Add a theme switch'}});
  await waitFor(()=>expect((screen.getByLabelText('Send change') as HTMLButtonElement).disabled).toBe(false));
  fireEvent.keyDown(input,{key:'Enter',shiftKey:true});expect(send).not.toHaveBeenCalled();
  fireEvent.keyDown(input,{key:'Enter'});fireEvent.keyDown(input,{key:'Enter'});
  expect(send).toHaveBeenCalledWith('s','Add a theme switch');expect(send).toHaveBeenCalledTimes(1);
 }finally{cleanup();vi.restoreAllMocks()}
});

test('coalesces refresh failures and retains the draft when retry succeeds', async () => {
 const project = {id:'p',name:'Demo',githubRepoFullName:'demo/project',otherPeople:0,current:null};
 const user = {id:'u',email:'u@example.test'};
 const session = {id:'s',projectId:'p',userId:'u',status:'RUNNING' as const};
 const load = vi.spyOn(api,'session').mockRejectedValueOnce(new Error('Offline')).mockResolvedValue(session);
 vi.spyOn(api,'messages').mockResolvedValue([]);
 const retryWorkspace = vi.fn();
 const props = {id:'s',user,role:'MEMBER' as const,project,retryWorkspace};
 try {
  const view = render(<SessionPage {...props} workspaceError={new Error('Offline')}/>);
  await screen.findByText('Workspace and session updates interrupted');
  expect(screen.getAllByRole('alert')).toHaveLength(1);
  expect(screen.getAllByText('Vendi could not complete this request.')).toHaveLength(1);

  const input = screen.getByRole('textbox') as HTMLTextAreaElement;
  fireEvent.change(input, {target:{value:'Keep this draft'}});
  expect((screen.getByLabelText('Send change') as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', {name:'Retry now'}));
  expect(retryWorkspace).toHaveBeenCalledTimes(1);
  view.rerender(<SessionPage {...props}/>);
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  expect(load).toHaveBeenCalledTimes(2);
  expect(input.value).toBe('Keep this draft');
  expect((screen.getByLabelText('Send change') as HTMLButtonElement).disabled).toBe(false);
 } finally {
  cleanup();
  vi.restoreAllMocks();
 }
});
