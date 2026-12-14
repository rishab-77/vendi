import { Router } from 'express';
import { randomBytes, createHash } from 'node:crypto';
import { z } from 'zod';
import { requireOrg } from '../middleware/requireOrg.ts';
import { requireAuth } from '../middleware/requireAuth.ts';
import { prisma } from '../lib/prisma.ts';
import { HttpError } from '../middleware/errorHandler.ts';
export const invites = Router();
const hash = (token: string) => createHash('sha256').update(token).digest('hex');
invites.post('/orgs/:orgId/invites', requireAuth, requireOrg('ADMIN'), async (req, res) => {
  const body = z.object({ email: z.string().email().toLowerCase().optional(), role: z.enum(['ADMIN','MEMBER']).default('MEMBER') }).strict().parse(req.body ?? {});
  if (body.email) {
    const orgId = res.locals.orgId;
    const existing = await prisma.orgMember.findFirst({where:{orgId,user:{email:body.email}},select:{id:true}});
    if (existing) throw new HttpError(409,'This person already belongs to the workspace.');
    const pending = await prisma.orgInvite.findFirst({where:{orgId,email:body.email,acceptedAt:null,expiresAt:{gt:new Date()}},select:{id:true}});
    if (pending) throw new HttpError(409,'An invitation is already pending. Cancel it first to change the role.');
  }
  const token = randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 7 * 86400000);
  await prisma.orgInvite.create({ data: { ...body, orgId: res.locals.orgId, token: hash(token), expiresAt } });
  res.status(201).json({ token, expiresAt });
});
const open = () => ({ acceptedAt:null, expiresAt:{gt:new Date()} });
invites.get('/invites', requireAuth, async (_,res)=>{
  const {id,email}=res.locals.user;
  res.json(await prisma.orgInvite.findMany({
    where:{...open(),email,org:{members:{none:{userId:id}}}},
    select:{id:true,role:true,expiresAt:true,org:{select:{name:true}}}
  }));
});
invites.get('/orgs/:orgId/invites',requireAuth,requireOrg('ADMIN'),async (_,res)=>{
  res.json(await prisma.orgInvite.findMany({
    where:{...open(),orgId:res.locals.orgId,email:{not:null}},
    select:{id:true,email:true,role:true,expiresAt:true}
  }));
});
invites.delete('/orgs/:orgId/invites/:id',requireAuth,requireOrg('ADMIN'),async (req,res)=>{
  await prisma.orgInvite.deleteMany({where:{id:String(req.params.id),orgId:res.locals.orgId,acceptedAt:null}});
  res.sendStatus(204);
});
invites.post('/invites/accept', requireAuth, async (req, res) => {
  const input = z.union([
    z.object({ token: z.string().regex(/^[a-f0-9]{64}$/) }).strict(),
    z.object({ id: z.string().min(1).max(128) }).strict()
  ]).parse(req.body);
  const user = res.locals.user;
  const member = await prisma.$transaction(async tx => {
    const target = 'id' in input
      ? {id:input.id,email:user.email}
      : {token:hash(input.token),OR:[{email:null},{email:user.email}]};
    const invite = await tx.orgInvite.findFirst({where:{...open(),...target}});
    if(!invite)throw new HttpError(409,'Invite unavailable');
    const claimed = await tx.orgInvite.updateMany({where:{...open(),...target,id:invite.id},data:{acceptedAt:new Date()}});
    if(!claimed.count)throw new HttpError(409,'Invite unavailable');
    return tx.orgMember.upsert({ where: { userId_orgId: { orgId: invite.orgId, userId: user.id } }, update: {}, create: { orgId: invite.orgId, userId: user.id, role: invite.role } });
  });
  res.json(member);
});
