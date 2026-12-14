import { Router, type Request, type Response } from 'express';
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { encrypt, decrypt } from '../lib/crypto.ts';
import { prisma } from '../lib/prisma.ts';
import { requireAuth, getSessionId } from '../middleware/requireAuth.ts';
import { origin, validState } from './oauth.ts';

export const reviewerApp = Router();
const callback = origin + '/api/auth/reviewer/callback';
const stateCookie = '__Host-vendi_review_state';
const accessCookie = '__Host-vendi_review';
const secure = { secure:true, httpOnly:true, sameSite:'lax' as const, path:'/' };
const digest = (value:string) => createHash('sha256').update(value).digest('base64url');
const proof = (session:string, state:string) => getSessionId('review:'+session+':'+state);
export const configured = () => Boolean(process.env.GITHUB_APP_CLIENT_ID?.trim() && process.env.GITHUB_APP_CLIENT_SECRET?.trim());

function cookie(req:Request, name:string) {
  return req.headers.cookie?.split(';').map(v=>v.trim()).find(v=>v.startsWith(name+'='))?.slice(name.length+1) ?? '';
}

export function clearReviewCookies(res:Response) {
  res.clearCookie(accessCookie,secure);
  res.clearCookie(stateCookie,secure);
}

// A user access token acts as the reviewer, never the installation bot.
export function reviewerToken(req:Request, session:string, githubId:string|null):string|undefined {
  try {
    const sealed = JSON.parse(Buffer.from(cookie(req,accessCookie),'base64url').toString());
    const data = JSON.parse(decrypt(sealed));
    if (githubId && data.githubId===githubId && data.session===session &&
        data.client===process.env.GITHUB_APP_CLIENT_ID && data.until>Date.now()) return data.token;
  } catch { /* Missing, expired or invalid cookies require fresh authorization. */ }
}

reviewerApp.use(requireAuth);
reviewerApp.get('/start',(req,res)=>{
  if (!configured()) return res.redirect(origin+'/?review=setup#reviews');
  const session = res.locals.sessionId;
  const saved = randomBytes(32).toString('hex')+'.'+Date.now();
  const params = new URLSearchParams({
    client_id:process.env.GITHUB_APP_CLIENT_ID!, redirect_uri:callback,
    state:digest(saved), code_challenge:digest(proof(session,saved)), code_challenge_method:'S256'
  });
  res.cookie(stateCookie,saved,{...secure,maxAge:600000});
  res.redirect('https://github.com/login/oauth/authorize?'+params);
});

async function github(url:string, init:RequestInit) {
  const response = await fetch(url,{...init,redirect:'error',signal:AbortSignal.timeout(10000)});
  if (!response.ok) throw Error('GitHub authorization failed');
  return response.json();
}

reviewerApp.get('/callback',async(req,res)=>{
  const saved = cookie(req,stateCookie);
  const session = res.locals.sessionId;
  res.set('Referrer-Policy','no-referrer');
  res.clearCookie(stateCookie,secure);
  const finish = (result:string)=>res.redirect(303,origin+'/?review='+result+'#reviews');
  if (!configured() || !validState(saved,req.query.state) || typeof req.query.code!=='string' || !req.query.code)
    return finish('retry');
  try {
    const {githubId} = await prisma.user.findUniqueOrThrow({where:{id:res.locals.user.id},select:{githubId:true}});
    if (!githubId) return finish('account');
    const grant = z.object({access_token:z.string().startsWith('ghu_'),expires_in:z.number().positive().optional()})
      .parse(await github('https://github.com/login/oauth/access_token',{
        method:'POST', headers:{Accept:'application/json'},
        body:new URLSearchParams({client_id:process.env.GITHUB_APP_CLIENT_ID!,
          client_secret:process.env.GITHUB_APP_CLIENT_SECRET!,code:req.query.code,
          redirect_uri:callback,code_verifier:proof(session,saved)})
      }));
    const profile = await github('https://api.github.com/user',{headers:{
      Authorization:'Bearer '+grant.access_token,Accept:'application/vnd.github+json','User-Agent':'Vendi'
    }});
    if (String(profile.id)!==githubId) return finish('account');
    const maxAge = Math.min(grant.expires_in ?? 28800,28800)*1000;
    const sealed = encrypt(JSON.stringify({githubId,session,client:process.env.GITHUB_APP_CLIENT_ID,
      token:grant.access_token,until:Date.now()+maxAge}));
    res.cookie(accessCookie,Buffer.from(JSON.stringify(sealed)).toString('base64url'),{...secure,maxAge});
    finish('connected');
  } catch { finish('retry'); }
});
