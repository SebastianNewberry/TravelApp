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
    const openrouter_api_key = new sst.Secret("OPENROUTER_API_KEY");
    const parallel_api_key = new sst.Secret("PARALLEL_API_KEY");
    const google_places_api_key = new sst.Secret("GOOGLE_PLACES_API_KEY");

    const coreSecrets = [
      database_connection,
      better_auth_secret,
      better_auth_url,
      google_places_api_key,
    ];

    const aiSecrets = [
      database_connection,
      better_auth_secret,
      better_auth_url,
      openrouter_api_key,
      parallel_api_key,
      google_places_api_key,
    ];

    // CORS is handled in Hono (echoes exact Origin + credentials: true),
    // which avoids AWS Lambda Function URL's 6-char method limit ("OPTIONS")
    // and prevents duplicate Access-Control-Allow-Origin headers on web.

    // Fast Backend Lambda Function: Auth, Trips, Flights, Activities CRUD
    const api = new sst.aws.Function("Api", {
      handler: "server/index.handler",
      timeout: "60 seconds",
      memory: "1024 MB",
      link: coreSecrets,
      nodejs: {
        install: [
          "@neondatabase/serverless",
          "drizzle-orm",
          "better-auth",
        ],
      },
      url: {
        cors: false,
      },
    });

    // Dedicated Long-Running AI Lambda: OpenRouter + Mastra + Parallel Search + Places enrichment
    // Separate from Api (same pattern as thesivest ResearchFunction) so multi-step AI never times out.
    const aiApi = new sst.aws.Function("AiApi", {
      handler: "server/ai-lambda.handler",
      timeout: "10 minutes",
      memory: "2048 MB",
      streaming: true,
      link: aiSecrets,
      nodejs: {
        install: [
          "@neondatabase/serverless",
          "drizzle-orm",
          "better-auth",
          "@mastra/core",
        ],
      },
      url: {
        cors: false,
      },
    });

    // Deploy Expo Web as an AWS StaticSite (S3 + CloudFront)
    // --clear ensures Metro never serves stale cached EXPO_PUBLIC_* values from local .env
    const web = new sst.aws.StaticSite("Web", {
      build: {
        command: "npx expo export -p web --clear",
        output: "dist",
      },
      environment: {
        EXPO_PUBLIC_API_URL: api.url,
        EXPO_PUBLIC_AI_API_URL: aiApi.url,
      },
    });

    return {
      api: api.url,
      aiApi: aiApi.url,
      web: web.url,
    };
  },
});
