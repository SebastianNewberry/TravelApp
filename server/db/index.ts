import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import { Resource } from "sst";
import * as schema from "./schema";

// Retrieve database URL from SST Resource or fallback to process.env for local scripts/migrations
const getDatabaseUrl = (): string => {
  try {
    if (typeof Resource !== "undefined" && (Resource as any).DATABASE_URL_POOLER?.value) {
      return (Resource as any).DATABASE_URL_POOLER.value;
    }
  } catch {
    // SST Resource not available in non-SST runtime
  }
  return process.env.DATABASE_URL_POOLER || "";
};

const databaseUrl = getDatabaseUrl();

if (!databaseUrl && process.env.NODE_ENV !== "test") {
  console.warn(
    "⚠️ DATABASE_URL_POOLER is missing or empty. Set it via `sst secret set` or in your .env file.",
  );
}

export const client = neon(databaseUrl);
export const db = drizzle(client, { schema });
export * from "./schema";
