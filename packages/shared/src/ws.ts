import { z } from 'zod';
const sid = z.string().min(1);

export const ClientMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('join_session'), sessionId: sid }),
  z.object({ type: z.literal('leave_session'), sessionId: sid }),
  z.object({ type: z.literal('chat_message'), sessionId: sid, content: z.string().min(1).max(4000) }),
  z.object({ type: z.literal('stop_session'), sessionId: sid }),
]);

export const ServerMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('session_status'), sessionId: sid, status: z.string(), detail: z.string().optional() }),
  z.object({ type: z.literal('chat_message'), sessionId: sid, id: z.string(), role: z.enum(['USER', 'ASSISTANT', 'SYSTEM']), content: z.string() }),
  z.object({ type: z.literal('agent_status'), sessionId: sid, text: z.string() }),
  z.object({ type: z.literal('preview_updated'), sessionId: sid }),
  z.object({ type: z.literal('cost_update'), sessionId: sid, costUsd: z.number(), tokensIn: z.number(), tokensOut: z.number() }),
  z.object({ type: z.literal('verdict'), sessionId: sid, verdict: z.enum(['ready', 'needs_dev_review', 'blocked', 'nothing_changed']), summary: z.string(), risks: z.array(z.string()) }),
  z.object({ type: z.literal('conflict_warning'), sessionId: sid, otherActiveSessions: z.number() }),
  z.object({ type: z.literal('error'), message: z.string() }),
]);
export type ClientMessage = z.infer<typeof ClientMessage>;
export type ServerMessage = z.infer<typeof ServerMessage>;
