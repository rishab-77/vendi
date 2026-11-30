import { app } from "./app.ts";
import { env } from "./config/env.ts";

app.listen(env.PORT, "127.0.0.1", () => {
  console.log(`Vendi is running at http://127.0.0.1:${env.PORT}`);
});