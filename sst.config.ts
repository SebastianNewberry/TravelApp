/// <reference path="./.sst/platform/config.d.ts" />

export default $config({
  app(input) {
    return {
      name: "travelapp",
      removal: input?.stage === "production" ? "retain" : "remove",
      home: "aws",
    };
  },
  async run() {
    // SST Secrets matching thesivest pattern
    const database_connection = new sst.Secret("DATABASE_URL_POOLER");
    const better_auth_secret = new sst.Secret("BETTER_AUTH_SECRET");
    const better_auth_url = new sst.Secret("BETTER_AUTH_URL");
    const openai_api_key = new sst.Secret("OPENAI_API_KEY");

    const secrets = [
      database_connection,
      better_auth_secret,
      better_auth_url,
      openai_api_key,
    ];

    // Backend Lambda Function running Hono with Better Auth & AI travel APIs
    const api = new sst.aws.Function("Api", {
      handler: "server/index.handler",
      timeout: "60 seconds",
      memory: "1024 MB",
      link: secrets,
      nodejs: {
        install: [
          "@neondatabase/serverless",
          "drizzle-orm",
          "better-auth",
        ],
      },
      url: {
        cors: {
          allowOrigins: ["*"],
          allowMethods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
          allowHeaders: ["Content-Type", "Cookie", "Authorization"],
          allowCredentials: true,
        },
      },
    });

    // Deploy Expo Web as an AWS StaticSite (S3 + CloudFront)
    const web = new sst.aws.StaticSite("Web", {
      build: {
        command: "npx expo export -p web",
        output: "dist",
      },
      environment: {
        EXPO_PUBLIC_API_URL: api.url,
      },
    });

    return {
      api: api.url,
      web: web.url,
    };
  },
});
