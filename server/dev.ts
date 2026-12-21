import { serve } from "@hono/node-server";
import app from "./index";

const port = Number(process.env.PORT) || 3000;
console.log(`🚀 TravelApp API server running at http://0.0.0.0:${port}`);
console.log(`📡 Ready to accept requests from Expo (http://192.168.50.185:${port})`);

serve({
  fetch: app.fetch,
  port,
  hostname: "0.0.0.0",
});
