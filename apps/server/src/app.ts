/// <reference lib="es2022" />
// Include runtime types when a function builder compiles this entry outside the workspace config.
import { reviewerApp } from './routes/reviewerApp.ts';
import { oauth, origin } from './routes/oauth.ts';
import {reviews} from "./routes/reviews.ts";
import { sessions } from "./routes/sessions.ts";
import { github } from "./routes/github.ts";
import { projects } from "./routes/projects.ts";
import { invites } from "./routes/invites.ts";
import { orgAdmin } from "./routes/orgAdmin.ts";
import express from "express";
import { errorHandler } from "./middleware/errorHandler.ts";
import { authRouter } from "./routes/auth.ts";
import { apiKeyRouter } from "./routes/apiKey.ts";
import { orgRouter } from "./routes/orgs.ts";
import { prisma } from "./lib/prisma.ts";

export const app = express();
export default app;

app.use((req,res,next)=>{
  res.set('Cache-Control','private, no-store');
  const hosted = process.env.VERCEL === '1' || process.env.NODE_ENV === 'production';
  if (hosted && !['GET','HEAD','OPTIONS'].includes(req.method) && req.headers.origin && req.headers.origin !== origin) {
    return res.status(403).json({error:'Untrusted origin'});
  }
  next();
});
app.use(express.json());
app.use('/auth/github',oauth);
app.use('/auth/reviewer',reviewerApp);

app.use("/auth", authRouter);

app.get(["/", "/health"], (_req, res) => {
  res.status(200).json({ ok: true });
});
app.locals.checkDatabase = () => prisma.user.findFirst({ select: { id: true } });
app.get("/health/db", async (_req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    await app.locals.checkDatabase();
    res.json({ ok: true });
  } catch {
    res.status(503).json({ ok: false });
  }
});

app.use("/users/api-key", apiKeyRouter);

app.use("/orgs", orgRouter);

app.use("/orgs", orgAdmin);
app.use(invites);
app.use("/orgs/:orgId/projects", projects);
app.use("/github", github);
app.use("/sessions", sessions);
app.use("/orgs/:orgId/reviews",reviews);
app.use(errorHandler);
