import { availableSession } from '../sessions/availability.ts';
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.ts";
import { requireAuth } from "../middleware/requireAuth.ts";
import { requireOrg } from "../middleware/requireOrg.ts";

export const orgRouter = Router();

orgRouter.use(requireAuth);

const createOrgBody = z.object({
  name: z.string().trim().min(1).max(120),
  slug: z.string().min(1).max(100).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
}).strict();

orgRouter.post("/", async (req, res) => {
  const { name, slug } = createOrgBody.parse(req.body);

  const org = await prisma.organization.create({
    data: {
      name,
      slug,
      members: {
        create: {
          userId: res.locals.user.id,
          role: "ADMIN",
        },
      },
    },
    select: {
      id: true,
      name: true,
      slug: true,
      members: {
        select: { userId: true, role: true },
      },
    },
  });

  res.status(201).json(org);
});

orgRouter.get("/", async (_req, res) => {
  const userId = res.locals.user.id;

  const organizations = await prisma.organization.findMany({
    where: {
      members: {
        some: { userId },
      },
    },
    select: {
      id: true,
      name: true,
      slug: true,
    },
    orderBy: { name: "asc" },
  });

  res.json(organizations);
});

orgRouter.get("/:orgId", requireOrg("ADMIN"), async (_req, res) => {
  const org = await prisma.organization.findUniqueOrThrow({
    where: { id: res.locals.orgId },
    select: { id: true, name: true, slug: true },
  });

  res.json(org);
});

const updateOrgBody = createOrgBody.partial().refine(
  data => data.name !== undefined || data.slug !== undefined,
  { message: "Provide a name or slug to update" }
);

orgRouter.patch("/:orgId", requireOrg("ADMIN"), async (req, res) => {
  const changes = updateOrgBody.parse(req.body);

  const org = await prisma.organization.update({
    where: { id: res.locals.orgId },
    data: changes,
    select: { id: true, name: true, slug: true },
  });

  res.json(org);
});

orgRouter.get("/:orgId/members", requireOrg("MEMBER"), async (_req, res) => {
  const members = await prisma.orgMember.findMany({
    where: { orgId: res.locals.orgId },
    select: {
      userId: true,
      role: true,
      user: {
        select: { name: true, email: true },
      },
    },
    orderBy: { userId: "asc" },
  });

  res.json(members);
});
orgRouter.get("/:orgId/workspace", requireOrg("MEMBER"), async (_req, res) => {
  const orgId = res.locals.orgId;
  const userId = res.locals.user.id;
  const membership = await prisma.orgMember.findUniqueOrThrow({where:{userId_orgId:{userId,orgId}},select:{role:true}});
  const rows = await prisma.project.findMany({
    where:{orgId}, orderBy:{name:"asc"},
    select:{id:true,name:true,githubRepoFullName:true,defaultBranch:true,previewPort:true,maxSessionDurationMin:true,allowedFilePatterns:true,testCommand:true,publisherUserId:true, sessions:{
      where:{status:{in:["STARTING","RUNNING","STOPPING"]}},orderBy:{startedAt:"desc"},
      select:{id:true,userId:true,status:true,outcome:true,publishState:true,expiresAt:true,idleExpiresAt:true}
    }}
  });
  const recent=await prisma.session.findMany({where:{userId,project:{orgId},prUrl:{not:null}},select:{id:true,projectId:true,prUrl:true,outcome:true},orderBy:{startedAt:'desc'},take:30});
  const now = Date.now();
  res.json({role:membership.role, projects:rows.map(({sessions:stored,...project}) => {
    const sessions = stored.filter(row => availableSession(row, now));
    const own = sessions.find(row => row.userId === userId);
    const others = new Set(sessions.filter(row => row.userId !== userId && row.status === "RUNNING").map(row => row.userId));
    const retries = sessions.flatMap(row => {
      const state = row.publishState;
      if (row.status !== "STOPPING" || row.outcome || !state || typeof state !== "object" || Array.isArray(state)) return [];
      if (state.userId !== userId || (state.mode !== "pr" && state.mode !== "main")) return [];
      return [{sessionId:row.id,mode:state.mode}];
    });
    return {...project, recent:recent.filter(r=>r.projectId===project.id).slice(0,3), retries, otherPeople:others.size, current:own ? {id:own.id,status:own.status} : null};
  })});
});


orgRouter.get('/:orgId/activity',requireOrg('MEMBER'),async (_req,res)=>{
  const orgId=res.locals.orgId;
  const viewer=res.locals.user.id;
  const membership=await prisma.orgMember.findUniqueOrThrow({where:{userId_orgId:{userId:viewer,orgId}},select:{role:true}});
  const rows=await prisma.session.findMany({
    where:{project:{orgId},...(membership.role==='ADMIN'?{}:{userId:viewer})},
    orderBy:{startedAt:'desc'},take:50,
    select:{id:true,startedAt:true,status:true,outcome:true,prUrl:true,branchName:true,endedAt:true,
      expiresAt:true,idleExpiresAt:true,user:{select:{email:true}},project:{select:{name:true}},_count:{select:{messages:true}}}
  });
  res.json(rows.map(({expiresAt,idleExpiresAt,...r})=>({...r,status:
    ['STARTING','RUNNING'].includes(r.status)&&[expiresAt,idleExpiresAt].some(d=>d&&d.getTime()<=Date.now())?'TIMED_OUT':r.status})));
});
