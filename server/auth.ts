import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { expo } from "@better-auth/expo";
import { Resource } from "sst";
import { db } from "./db";

const getSecret = (): string => {
  try {
    if (typeof Resource !== "undefined" && (Resource as any).BETTER_AUTH_SECRET?.value) {
      return (Resource as any).BETTER_AUTH_SECRET.value;
    }
  } catch {
    // SST Resource not available in non-SST runtime
  }
  return process.env.BETTER_AUTH_SECRET || "default_travel_app_dev_secret_key_12345";
};

const getBaseUrl = (): string | undefined => {
  try {
    if (typeof Resource !== "undefined" && (Resource as any).BETTER_AUTH_URL?.value) {
      return (Resource as any).BETTER_AUTH_URL.value.replace(/\/$/, "");
    }
  } catch {
    // SST Resource not available in non-SST runtime
  }
  return process.env.BETTER_AUTH_URL?.replace(/\/$/, "") || "http://localhost:3000";
};

const authSecret = getSecret();
const authUrl = getBaseUrl();

export const auth = betterAuth({
  secret: authSecret,
  baseURL: authUrl,
  database: drizzleAdapter(db, {
    provider: "pg",
  }),
  emailAndPassword: {
    enabled: true,
  },
  plugins: [
    expo(),
  ],
  user: {
    additionalFields: {
      bio: {
        type: "string",
        required: false,
      },
    },
  },
});
