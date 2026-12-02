import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().url().regex(/^postgres(ql)?:\/\//),
  ENCRYPTION_KEY: z.string().regex(/^[0-9a-f]{64}$/i),
  SESSION_SECRET: z.string().min(32),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  GEMINI_MODEL: z.string().min(1).default("gemini-3.1-flash-lite"),
  MAX_TOKENS_PER_SESSION: z.coerce.number().int().positive().default(100000),
  GEMINI_API_KEY: z.string().min(1).optional(),
  E2B_TEMPLATE: z.string().min(1).default("vendi-gemini-base"),
  E2B_API_KEY: z.string().min(1).optional(),
});

const result = envSchema.safeParse(process.env);

if (!result.success) {
  const invalidFields = result.error.issues.map(issue => issue.path.join("."));
  throw new Error(`Invalid environment settings: ${invalidFields.join(", ")}`);
}

export const env = result.data;