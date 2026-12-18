import presence from "@convex-dev/presence/convex.config.js";
import rateLimiter from "@convex-dev/rate-limiter/convex.config.js";
import staticHosting from "@convex-dev/static-hosting/convex.config";
import { defineApp } from "convex/server";
import { v } from "convex/values";

const app = defineApp({
  httpPrefix: "/api",
  env: {
    ASSEMBLYAI_API_KEY: v.optional(v.string()),
    TREG_TOKEN: v.optional(v.string()),
  },
});
app.use(staticHosting, { httpPrefix: "/" });
app.use(rateLimiter);
app.use(presence);

export default app;
