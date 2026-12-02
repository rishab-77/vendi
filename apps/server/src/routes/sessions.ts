import {publishing} from "../publish/service.ts";
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/requireAuth.ts';
import { e2b } from '../sessions/provider.ts';
import { lifecycle } from '../sessions/service.ts';
import {messages,submit,turnState} from '../agent/chat.ts';
export const sessionService = lifecycle(e2b);
export const sessions = Router();
sessions.use(requireAuth);
sessions.post('/', async (req, res) => {
  const { projectId } = z.object({ projectId: z.string().min(1) }).strict().parse(req.body);
  res.status(201).json(await sessionService.startSession(projectId, res.locals.user.id));
});
sessions.get('/:id', async (req, res) => res.json({...await sessionService.details(req.params.id, res.locals.user.id),...turnState(req.params.id)}));
sessions.post('/:id/stop', async (req, res) => res.json(await sessionService.stop(req.params.id, res.locals.user.id)));

sessions.post('/:id/messages',async(req,res)=>{
  await sessionService.details(req.params.id,res.locals.user.id);
  const {content}=z.strictObject({content:z.string().trim().min(1).max(4000)}).parse(req.body);
  res.status(202).json(await submit(req.params.id,content));
});
sessions.get('/:id/messages',async(req,res)=>{
  await sessionService.details(req.params.id,res.locals.user.id);
  const {after}=z.object({after:z.string().min(1).optional()}).parse(req.query);
  res.json(await messages(req.params.id,after));
});
const publisher = publishing();
sessions.post('/:id/publish',async(req,res)=>{
  const {mode}=z.strictObject({mode:z.enum(['pr','main'])}).parse(req.body);
  res.json(await publisher.publish(req.params.id,res.locals.user.id,mode));
});
sessions.post('/:id/discard',async(req,res)=>{
  res.json(await publisher.discard(req.params.id,res.locals.user.id));
});
sessions.get('/:id/preview',async(req,res)=>{
  const s=await sessionService.details(req.params.id,res.locals.user.id);
  if(s.status!=='RUNNING'||!s.previewUrl){res.sendStatus(409);return;}
  const url=new URL(s.previewUrl);
  if(url.protocol!=='https:'||!url.hostname.endsWith('.e2b.app')){res.sendStatus(409);return;}
  const href=url.origin;
  res.set('Referrer-Policy','no-referrer').type('html').send(
    '<!doctype html><title>Vendi preview</title><p><a target="_blank" rel="noopener noreferrer" href="'+href+'">Open in new tab</a></p>'+
    '<iframe title="Project preview" style="width:100%;height:85vh;border:0" src="'+href+'"></iframe>');
});
