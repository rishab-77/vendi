import { Router } from 'express';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { prisma } from '../lib/prisma.ts';
import { getSessionId } from '../middleware/requireAuth.ts';

export const origin = 'https://vendi-bice.vercel.app';
const redirect_uri = origin + '/api/auth/github/callback';
const cookie = '__Host-vendi_oauth';
const secure = { secure:true, httpOnly:true, sameSite:'lax' as const, path:'/' };
const random = () => randomBytes(32).toString('hex');
const digest = (s:string) => createHash('sha256').update(s).digest('base64url');
const configured = () => Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET && process.env.GITHUB_ALLOWED_IDS?.trim());
export const oauth = Router();

export function validState(saved:string, received:unknown, now=Date.now()) {
  if (!/^[a-f0-9]{64}\.\d{13}$/.test(saved) || typeof received !== 'string' || !/^[\w-]{43}$/.test(received)) return false;
  const age = now - Number(saved.split('.')[1]);
  return age >= 0 && age < 600000 && timingSafeEqual(Buffer.from(digest(saved)),Buffer.from(received));
}

async function json(url:string, init:RequestInit) {
  const response = await fetch(url,{...init,redirect:'error',signal:AbortSignal.timeout(12000)});
  if (!response.ok) throw Error('GitHub request failed');
  return response.json();
}

export async function identity(code:string, verifier:string) {
  const token = z.object({access_token:z.string().min(1)}).parse(await json('https://github.com/login/oauth/access_token',{
    method:'POST', headers:{Accept:'application/json'},
    body:new URLSearchParams({client_id:process.env.GITHUB_CLIENT_ID!,client_secret:process.env.GITHUB_CLIENT_SECRET!,code,redirect_uri,code_verifier:verifier})
  }));
  const headers = {Authorization:'Bearer '+token.access_token,Accept:'application/vnd.github+json','User-Agent':'Vendi'};
  const profile = z.object({id:z.number().int().positive()}).parse(await json('https://api.github.com/user',{headers}));
  const githubId = String(profile.id);
  if (!process.env.GITHUB_ALLOWED_IDS?.split(',').map(x=>x.trim()).includes(githubId)) return null;
  const emails = z.array(z.object({email:z.string(),verified:z.boolean(),primary:z.boolean()}))
    .parse(await json('https://api.github.com/user/emails',{headers}));
  const email = z.string().email().parse(emails.find(e=>e.primary && e.verified)?.email).toLowerCase();
  return {githubId,email};
}

oauth.get('/status',(_req,res)=>{res.json({enabled:configured()});});
oauth.get('/start',(_req,res)=>{
  if (!configured()) return res.redirect(origin+'/?signin=setup#login');
  const saved = random()+'.'+Date.now();
  const params = new URLSearchParams({
    client_id:process.env.GITHUB_CLIENT_ID!, redirect_uri, scope:'user:email',
    state:digest(saved), code_challenge:digest(getSessionId('pkce:'+saved)),code_challenge_method:'S256'
  });
  res.cookie(cookie,saved,{...secure,maxAge:600000});
  res.redirect('https://github.com/login/oauth/authorize?'+params);
});
oauth.get('/callback',async(req,res)=>{
  res.set('Referrer-Policy','no-referrer');
  const saved = req.headers.cookie?.split(';').map(x=>x.trim()).find(x=>x.startsWith(cookie+'='))?.slice(cookie.length+1) ?? '';
  res.clearCookie(cookie,secure);
  const fail = (reason:string)=>res.redirect(303,origin+'/?signin='+reason+'#login');
  if (!configured() || !validState(saved,req.query.state) || typeof req.query.code!=='string' || !req.query.code) return fail('retry');
  try {
    const account = await identity(req.query.code,getSessionId('pkce:'+saved));
    if (!account) return fail('access');
    // Never claim an existing account by matching an email address.
    const user = await prisma.user.upsert({where:{githubId:account.githubId},create:account,update:{email:account.email},select:{id:true}});
    const token = random(), expiresAt = new Date(Date.now()+7*86400000);
    await prisma.authSession.create({data:{id:getSessionId(token),userId:user.id,expiresAt}});
    res.cookie('vendi_session',token,{...secure,expires:expiresAt});
    res.redirect(303,origin+'/#projects');
  } catch {
    console.warn('GitHub sign-in failed during identity verification or session creation');
    fail('retry');
  }
});
