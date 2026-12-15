// @vitest-environment jsdom
import {it, expect, vi, afterEach} from 'vitest';
import {cleanup, fireEvent, render, screen} from '@testing-library/react';
import {Activity} from './Workspace';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('shows personal activity for members and filters published work', async () => {
  const row = {
    startedAt: new Date().toISOString(), status: 'COMPLETED',
    user: {email:'editor@example.test'}, _count: {messages:3}
  };
  const fetcher = vi.fn(async () => Response.json([
    {...row, id:'1', project:{name:'Draft'}, outcome:'DISCARDED'},
    {...row, id:'2', project:{name:'Released'}, outcome:'COMMITTED_TO_MAIN',
      prUrl:'https://github.com/example/site/pull/4'}
  ]));
  vi.stubGlobal('fetch',fetcher);
  render(<Activity group={{id:'org', name:'Studio', role:'MEMBER', projects:[]}}/>);
  await screen.findByText(/Your sessions/);
  expect(fetcher).toHaveBeenCalledWith('/api/orgs/org/activity',expect.objectContaining({method:'GET'}));
  expect(screen.getByText('Draft')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Merged'}));
  expect(screen.queryByText('Draft')).toBeNull();
  expect(screen.getByText('Released')).toBeTruthy();
  expect(screen.getByRole('link').getAttribute('href')).toBe('https://github.com/example/site/pull/4');
});
