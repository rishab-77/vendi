import { sessionService } from "./routes/sessions.ts";
import { app } from "./app.ts";
import { env } from "./config/env.ts";

export default app;

if (process.env.VERCEL !== "1") {
  app.listen(env.PORT, "127.0.0.1", () => {
    console.log(`Vendi is running at http://127.0.0.1:${env.PORT}`);
  });
  const sweep = () => sessionService.cleanup().catch(() => console.error('Session cleanup failed'));
  void sweep();
  setInterval(sweep, 5 * 60_000).unref();
}
