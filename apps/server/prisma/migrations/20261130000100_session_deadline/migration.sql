ALTER TABLE "Session" ADD COLUMN "expiresAt" TIMESTAMP(3);
UPDATE "Session" s SET "expiresAt" = s."startedAt" + p."maxSessionDurationMin" * interval '1 minute'
FROM "Project" p WHERE s."projectId" = p.id;
