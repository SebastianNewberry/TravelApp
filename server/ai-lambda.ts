import { Hono } from "hono";
import { streamHandle } from "hono/aws-lambda";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { registerAiRoutes } from "./routes/ai";
import { resolveCorsOrigin } from "./services/cors";

/**
 * Dedicated long-running AWS Lambda for AI Concierge, Parallel Web Search,
 * and Google Places activity enrichment (10-minute timeout, 2048 MB RAM in sst.config.ts).
 */
const aiApp = new Hono();

aiApp.use("*", logger());
aiApp.use(
  "*",
  cors({
    origin: (origin) => resolveCorsOrigin(origin),
    allowHeaders: ["Content-Type", "Authorization", "Cookie", "Accept"],
    allowMethods: ["GET", "POST", "OPTIONS"],
    credentials: true,
  }),
);

aiApp.get("/", (c) => {
  return c.json({
    status: "ok",
    service: "TravelApp AI Lambda",
    version: "2.0.0",
    time: new Date().toISOString(),
  });
});

registerAiRoutes(aiApp);

export const handler = streamHandle(aiApp);
export default aiApp;
