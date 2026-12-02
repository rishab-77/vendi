ALTER TABLE "Project" ADD COLUMN "frontendStartCommand" TEXT,
  ADD COLUMN "backendStartCommand" TEXT,
  ADD COLUMN "backendUrlEnvVar" TEXT NOT NULL DEFAULT 'VITE_API_URL',
  ADD COLUMN "publisherUserId" TEXT REFERENCES "User"("id") ON DELETE SET NULL;
ALTER TABLE "Session" ADD COLUMN "idleExpiresAt" TIMESTAMP(3), ADD COLUMN "publishState" JSONB, ADD COLUMN "errorMessage" TEXT;
