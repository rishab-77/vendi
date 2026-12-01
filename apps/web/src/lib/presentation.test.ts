import { describe,it,expect } from 'vitest';
import { canShip } from '@vendi/shared';
import { banners,decision,mayResume } from './presentation';
describe('publishing controls',()=>{
  it('explains each verdict with a visible non-color signal',()=>{
    expect(banners.ready?.text).toBe('Looks safe to publish.');
    expect(banners.needs_dev_review?.text).toBe('A developer should look at this first.');
    expect(banners.blocked?.text).toBe("This touched areas your team doesn't allow.");
    expect(banners.nothing_changed).toBeNull();
    for(const banner of Object.values(banners))if(banner)expect(banner.icon).toBeTruthy();
  });
  for(const verdict of ['ready','needs_dev_review','blocked','nothing_changed'] as const)
    for(const role of ['ADMIN','MEMBER'] as const)
      for(const mode of ['pr','main'] as const)
        it([verdict,role,mode].join(' / '),()=>{
          expect(decision(verdict,mode,role,false)).toEqual(canShip(verdict,mode,role));
          expect(decision(verdict,mode,role,true).ok).toBe(false);
        });
});

it('only resumes the pending publication mode while stopping and idle',()=>{
  expect(mayResume('STOPPING','pr','pr',false,'MEMBER')).toBe(true);
  expect(mayResume('STOPPING','main','main',false,'ADMIN')).toBe(true);
  expect(mayResume('STOPPING','main','main',false,'MEMBER')).toBe(false);
  expect(mayResume('STOPPING','pr','main',false,'ADMIN')).toBe(false);
  expect(mayResume('STOPPING','pr','discard',false,'ADMIN')).toBe(false);
  expect(mayResume('STOPPING',undefined,'pr',false,'ADMIN')).toBe(false);
  expect(mayResume('STOPPING','pr','pr',true,'MEMBER')).toBe(false);
  expect(mayResume('COMPLETED','pr','pr',false,'MEMBER')).toBe(false);
});
