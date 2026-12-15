// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import {Showcase} from './Showcase';

afterEach(()=>{
  cleanup();
  vi.unstubAllGlobals();
  history.replaceState(null,'','/');
});

it('opens publicly with evidence and no account requirement',()=>{
  render(<Showcase/>);
  expect(screen.getByText('See a real pull request ↗').getAttribute('href')).toContain('/pull/4');
  expect(screen.queryByText('Workspace')).toBeNull();
});

it('edits, compares, requests revisions and approves without a network call',()=>{
  history.replaceState(null,'','#demo');
  const network=vi.fn();
  vi.stubGlobal('fetch',network);
  render(<Showcase/>);
  const click=(name:string)=>fireEvent.click(screen.getByRole('button',{name}));
  fireEvent.change(screen.getByLabelText(/Headline or/),{target:{value:'Set the homepage heading to Trail & sky'}});
  click('Apply to preview');
  click('Before');
  expect(screen.getByText('Explore the mountains')).toBeTruthy();
  click('After');
  expect(screen.getByText('Trail & sky')).toBeTruthy();
  click('Show saved FAQ');
  expect(screen.getByText('When should I visit?')).toBeTruthy();
  click('Send for sample review →');
  expect(screen.getByText('+ <h2>Trail &amp; sky</h2>')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Developer feedback'),{target:{value:'Shorten the title'}});
  click('Request changes');
  expect(screen.getByText(/Shorten the title/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText(/Headline or/),{target:{value:'Trails'}});
  click('Apply to preview');
  click('Send for sample review →');
  click('Approve sample');
  expect(screen.getByText('Sample review approved')).toBeTruthy();
  click('Merge sample into main');
  expect(screen.getByText(/Sample merged into main/)).toBeTruthy();
  expect(network).not.toHaveBeenCalled();
});
