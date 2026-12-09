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
export const app = express();

app.use(express.json());

app.use("/auth", authRouter);

app.get("/health", (_req, res) => {
  res.status(200).json({ ok: true });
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
