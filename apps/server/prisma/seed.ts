import { PrismaClient } from '@prisma/client';
process.loadEnvFile('.env');
if (process.env.NODE_ENV === 'production') throw new Error('Demo seed requires a development database.');
const db = new PrismaClient();
try {
  await db.$transaction(async tx => {
    const org = await tx.organization.upsert({where:{slug:'vendi-demo'}, update:{}, create:{slug:'vendi-demo',name:'Vendi demo'}});
    const users = [];
    for (const [email,role] of [['admin@vendi.test','ADMIN'],['member@vendi.test','MEMBER'],['reviewer@vendi.test','ADMIN']] as const) {
      const user = await tx.user.upsert({where:{email},update:{},create:{email}});
      await tx.orgMember.upsert({where:{userId_orgId:{orgId:org.id,userId:user.id}},update:{role},create:{orgId:org.id,userId:user.id,role}});
      users.push(user);
    }
    const repo = process.env.DEMO_REPO || 'rishab-77/vendi-test-app';
    const branch = process.env.DEMO_BRANCH || 'main';
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error('DEMO_REPO must be owner/repository.');
    const data = {orgId:org.id,publisherUserId:users[0].id,name:repo.split('/')[1],githubRepoFullName:repo,
      githubRepoUrl:'https://github.com/'+repo,defaultBranch:branch,allowedFilePatterns:['index.html','src/**','README.md'],
      testCommand:'npm run build',previewPort:5173,maxSessionDurationMin:60,startupCommands:[],requiredServices:[]};
    const id = 'demo:'+org.id+':'+repo+':'+branch;
    await tx.project.upsert({where:{id},create:{id,...data},update:{}});
  });
  console.log('Demo workspace ready for admin@vendi.test and member@vendi.test.');
} finally { await db.$disconnect(); }
