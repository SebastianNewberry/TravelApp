import { Hono } from "hono";
import {
  enrichActivityWithLiveSearch,
  findActivitiesForDestination,
  type ActivityRecord,
} from "../services/activities";
import { searchWebLive, type WebSearchResult } from "../services/parallel-search";
import {
  getBraveSearchApiKey,
  getGooglePlacesApiKey,
  getOpenAiApiKey,
  getOpenRouterApiKey,
  getOpenRouterModelId,
  getParallelApiKey,
} from "../services/secrets";

function extractToolArtifacts(response: any): {
  activities: ActivityRecord[];
  webSources: WebSearchResult[];
  rawToolResults: any[];
} {
  const collectedToolResults: any[] = [];
  if (Array.isArray(response?.toolResults)) {
    collectedToolResults.push(...response.toolResults);
  }
  if (Array.isArray(response?.steps)) {
    for (const step of response.steps) {
      if (Array.isArray(step?.toolResults)) {
        collectedToolResults.push(...step.toolResults);
      }
    }
  }

  const activityMap = new Map<string, ActivityRecord>();
  const sourceMap = new Map<string, WebSearchResult>();

  for (const item of collectedToolResults) {
    const payload = item?.payload ?? item;
    const output = payload?.result ?? item?.result ?? payload?.output ?? item?.output;
    if (!output || typeof output !== "object") continue;

    if (output.saved && output.activity?.id) {
      activityMap.set(output.activity.id, output.activity as ActivityRecord);
    }

    if (Array.isArray(output.results)) {
      for (const r of output.results) {
        if (r?.url && r?.title && !sourceMap.has(r.url)) {
          sourceMap.set(r.url, {
            title: r.title,
            url: r.url,
            description: r.description || "",
            hostname: r.hostname || r.url,
            age: r.age,
          });
        }
      }
    }
  }

  return {
    activities: Array.from(activityMap.values()),
    webSources: Array.from(sourceMap.values()).slice(0, 6),
    rawToolResults: collectedToolResults,
  };
}

export function getIntegrationsStatus() {
  const hasOpenRouter = Boolean(getOpenRouterApiKey());
  const hasOpenAi = Boolean(getOpenAiApiKey());
  const hasParallel = Boolean(getParallelApiKey());
  const hasBrave = Boolean(getBraveSearchApiKey());
  const hasGooglePlaces = Boolean(getGooglePlacesApiKey());

  return {
    openrouter: hasOpenRouter,
    openai: hasOpenAi,
    parallelSearch: hasParallel,
    braveSearch: hasBrave,
    webSearchProvider: hasParallel ? "parallel" : hasBrave ? "brave" : null,
    googlePlaces: hasGooglePlaces,
    activeModel: hasOpenRouter
      ? getOpenRouterModelId()
      : hasOpenAi
        ? "openai/gpt-4o-mini"
        : null,
  };
}

export function registerAiRoutes(app: Hono) {
  app.get("/api/ai/health", (c) => {
    return c.json({
      status: "healthy",
      runtime: "ai-lambda",
      timestamp: Date.now(),
      integrations: getIntegrationsStatus(),
    });
  });

  // Enrich an activity/event with Parallel Web Search + Google Places/Wikimedia photo
  app.post("/api/activities/:id/enrich", async (c) => {
    try {
      const id = c.req.param("id");
      const result = await enrichActivityWithLiveSearch(id);
      return c.json(result);
    } catch (error: any) {
      const status = error?.message === "Activity not found" ? 404 : 500;
      return c.json({ error: error.message || "Failed to enrich activity" }, status);
    }
  });

  // Direct Live Web Search endpoint (Parallel Search primary, Brave fallback)
  app.post("/api/search/web", async (c) => {
    try {
      const body = await c.req.json();
      const { query, focus, count = 6 } = body;
      if (!query || typeof query !== "string") {
        return c.json({ error: "query is required" }, 400);
      }
      const result = await searchWebLive({ query, focus, count });
      return c.json(result);
    } catch (error: any) {
      return c.json({ error: error.message || "Web search failed" }, 500);
    }
  });

  // AI Travel Chat Assistant endpoint (OpenRouter + Parallel Search + Google Places + Postgres)
  app.post("/api/chat", async (c) => {
    try {
      const body = await c.req.json();
      const { message, destination } = body;

      if (!message) {
        return c.json({ error: "Message is required" }, 400);
      }

      let agentReply: string;
      let recommendedActivities: ActivityRecord[] = [];
      let webSources: WebSearchResult[] = [];
      let toolResults: any[] = [];

      const openRouterKey = getOpenRouterApiKey();
      const openAiKey = getOpenAiApiKey();
      const hasLlmKey = Boolean(openRouterKey || openAiKey);
      const provider = openRouterKey ? "openrouter" : openAiKey ? "openai" : "none";

      if (hasLlmKey) {
        if (openRouterKey) process.env.OPENROUTER_API_KEY = openRouterKey;
        if (openAiKey) process.env.OPENAI_API_KEY = openAiKey;

        try {
          const { travelAgent } = await import("../mastra");
          const prompt = destination
            ? `User is planning a trip to ${destination}. Request: ${message}\nRemember to call webSearch for live events/venues when helpful, and call saveRecommendedActivity using exact real place/event names for each recommendation.`
            : `${message}\nRemember to call webSearch for live events/venues when helpful, and call saveRecommendedActivity using exact real place/event names for each recommendation.`;

          const response = await travelAgent.generate(
            [{ role: "user", content: prompt }],
            { maxSteps: 8 },
          );

          agentReply = response.text || "Here are curated recommendations for your trip.";
          const extracted = extractToolArtifacts(response);
          recommendedActivities = extracted.activities;
          webSources = extracted.webSources;
          toolResults = extracted.rawToolResults;
        } catch (agentError: any) {
          console.warn("Mastra agent execution warning:", agentError.message);
          agentReply = `I ran into a hiccup reaching the AI model (${agentError.message}), so here are top stored recommendations for ${destination || "your trip"} that you can tap to explore.`;
        }
      } else {
        agentReply = `[TravelConcierge] Set OPENROUTER_API_KEY in .env or SST secrets to activate live AI planning. Meanwhile, explore these stored experiences below!`;
      }

      if (recommendedActivities.length === 0 && destination) {
        recommendedActivities = await findActivitiesForDestination(destination, 4);
      }

      const status = getIntegrationsStatus();
      return c.json({
        reply: agentReply,
        agent: "TravelConcierge",
        provider,
        model: status.activeModel,
        webSearchProvider: status.webSearchProvider,
        googlePlacesEnabled: status.googlePlaces,
        activities: recommendedActivities,
        webSources,
        toolResults,
        suggestedActions: [
          { label: "Find Live Events", action: "find_events" },
          { label: "Top Local Food", action: "explore_food" },
          { label: "Search Flights", action: "search_flights" },
        ],
        timestamp: new Date().toISOString(),
      });
    } catch (error: any) {
      return c.json({ error: error.message || "Failed to process chat message" }, 500);
    }
  });
}
