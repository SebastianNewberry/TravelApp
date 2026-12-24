import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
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

export type ChatStreamEvent =
  | { type: "status"; message: string }
  | { type: "reasoning"; text: string }
  | {
      type: "tool";
      id?: string;
      name: string;
      status: "start" | "end";
      label: string;
    }
  | { type: "text"; text: string }
  | { type: "activity"; activity: ActivityRecord }
  | { type: "done"; payload: ChatSuccessPayload }
  | { type: "error"; error: string };

export interface ChatSuccessPayload {
  reply: string;
  agent: string;
  provider: string;
  model: string | null;
  webSearchProvider: "parallel" | "brave" | null;
  googlePlacesEnabled: boolean;
  activities: ActivityRecord[];
  webSources: WebSearchResult[];
  reasoning?: string;
  suggestedActions: { label: string; action: string }[];
  timestamp: string;
}

function unwrapToolOutput(item: any): any {
  const payload = item?.payload ?? item;
  return (
    payload?.result ??
    item?.result ??
    payload?.output ??
    item?.output ??
    payload
  );
}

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
    const output = unwrapToolOutput(item);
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

function collectActivityFromToolResult(result: any): ActivityRecord | null {
  const output = unwrapToolOutput(result);
  if (output?.saved && output.activity?.id) {
    return output.activity as ActivityRecord;
  }
  return null;
}

function collectSourcesFromToolResult(result: any): WebSearchResult[] {
  const output = unwrapToolOutput(result);
  if (!Array.isArray(output?.results)) return [];
  return output.results.filter((r: any) => r?.url && r?.title);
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
    webSearchProvider: (hasParallel ? "parallel" : hasBrave ? "brave" : null) as
      | "parallel"
      | "brave"
      | null,
    googlePlaces: hasGooglePlaces,
    activeModel: hasOpenRouter
      ? getOpenRouterModelId()
      : hasOpenAi
        ? "openai/gpt-4o-mini"
        : null,
  };
}

function buildPrompt(message: string, destination?: string) {
  return destination
    ? `User is planning a trip to ${destination}. Request: ${message}\nRemember to call webSearch for live events/venues when helpful, and call saveRecommendedActivity using exact real place/event names for each recommendation.`
    : `${message}\nRemember to call webSearch for live events/venues when helpful, and call saveRecommendedActivity using exact real place/event names for each recommendation.`;
}

function describeToolCall(toolName: string, args: any): string {
  if (toolName === "webSearch") {
    return args?.query
      ? `Searching the live web for “${args.query}”`
      : "Searching the live web";
  }
  if (toolName === "saveRecommendedActivity") {
    return args?.title ? `Saving ${args.title} as a pick` : "Saving a recommendation";
  }
  if (toolName === "searchFlights") {
    const origin = args?.origin ? String(args.origin).toUpperCase() : "";
    const destination = args?.destination ? String(args.destination).toUpperCase() : "";
    return origin && destination
      ? `Checking sample flights from ${origin} to ${destination}`
      : "Checking sample flight options";
  }
  if (toolName === "createItinerary") {
    return args?.destination
      ? `Drafting a ${args.days || ""}-day outline for ${args.destination}`.replace("  ", " ")
      : "Drafting a day-by-day outline";
  }
  return `Using ${toolName}`;
}

function modelSupportsReasoning(modelId: string | null): boolean {
  if (!modelId) return false;
  const id = modelId.toLowerCase();
  return (
    /\b(o1|o3|o4|gpt-5|r1|qwq)\b/.test(id) ||
    id.includes("reason") ||
    id.includes("thinking") ||
    id.includes("deepseek-r1")
  );
}

function getReasoningProviderOptions(modelId: string | null) {
  if (!modelSupportsReasoning(modelId)) return undefined;
  return {
    openai: { reasoningEffort: "medium" },
    openrouter: { reasoning: { effort: "medium" } },
  };
}

async function* iterateReadableStream(stream: ReadableStream<any>): AsyncGenerator<any> {
  if (typeof (stream as any)[Symbol.asyncIterator] === "function") {
    yield* stream as any;
    return;
  }

  const reader = stream.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value !== undefined) yield value;
    }
  } finally {
    reader.releaseLock();
  }
}

function suggestedActions() {
  return [
    { label: "Find Live Events", action: "find_events" },
    { label: "Top Local Food", action: "explore_food" },
    { label: "Search Flights", action: "search_flights" },
  ];
}

async function runTravelChat(options: {
  message: string;
  destination?: string;
  emit?: (event: ChatStreamEvent) => Promise<void> | void;
}): Promise<ChatSuccessPayload> {
  const { message, destination, emit } = options;
  const send = async (event: ChatStreamEvent) => {
    if (emit) await emit(event);
  };

  const status = getIntegrationsStatus();
  const openRouterKey = getOpenRouterApiKey();
  const openAiKey = getOpenAiApiKey();
  const hasLlmKey = Boolean(openRouterKey || openAiKey);
  const provider = openRouterKey ? "openrouter" : openAiKey ? "openai" : "none";

  let agentReply = "";
  let reasoningText = "";
  const recommendedActivities: ActivityRecord[] = [];
  const webSources: WebSearchResult[] = [];
  const seenActivityIds = new Set<string>();
  const seenSourceUrls = new Set<string>();

  const rememberActivity = async (activity: ActivityRecord) => {
    if (seenActivityIds.has(activity.id)) return;
    seenActivityIds.add(activity.id);
    recommendedActivities.push(activity);
    await send({ type: "activity", activity });
  };

  const rememberSources = (results: WebSearchResult[]) => {
    for (const result of results) {
      if (!result?.url || seenSourceUrls.has(result.url)) continue;
      seenSourceUrls.add(result.url);
      webSources.push({
        title: result.title,
        url: result.url,
        description: result.description || "",
        hostname: result.hostname || result.url,
        age: result.age,
      });
    }
  };

  await send({
    type: "status",
    message: destination
      ? `Planning ${destination} and checking live sources…`
      : "Planning your trip and checking live sources…",
  });

  if (hasLlmKey) {
    if (openRouterKey) process.env.OPENROUTER_API_KEY = openRouterKey;
    if (openAiKey) process.env.OPENAI_API_KEY = openAiKey;

    try {
      const { travelAgent } = await import("../mastra");
      const prompt = buildPrompt(message, destination);
      const reasoningOptions = getReasoningProviderOptions(status.activeModel);

      const stream = await travelAgent.stream([{ role: "user", content: prompt }], {
        maxSteps: 10,
        ...(reasoningOptions ? { providerOptions: reasoningOptions } : {}),
      });

      let writingStarted = false;

      for await (const chunk of iterateReadableStream(stream.fullStream as any)) {
        const type = (chunk as any)?.type;
        const payload = (chunk as any)?.payload ?? {};

        if (type === "reasoning-delta" && payload.text) {
          reasoningText += payload.text;
          await send({ type: "reasoning", text: payload.text });
          continue;
        }

        if (type === "tool-call") {
          await send({
            type: "tool",
            id: payload.toolCallId,
            name: payload.toolName || "tool",
            status: "start",
            label: describeToolCall(payload.toolName || "tool", payload.args),
          });
          continue;
        }

        if (type === "tool-result") {
          const activity = collectActivityFromToolResult(chunk);
          if (activity) await rememberActivity(activity);
          rememberSources(collectSourcesFromToolResult(chunk));
          await send({
            type: "tool",
            id: payload.toolCallId,
            name: payload.toolName || "tool",
            status: "end",
            label:
              payload.toolName === "saveRecommendedActivity" && activity?.title
                ? `Saved ${activity.title}`
                : payload.toolName === "webSearch"
                  ? "Live web results ready"
                  : payload.toolName === "createItinerary"
                    ? "Day-by-day outline ready"
                    : payload.toolName === "searchFlights"
                      ? "Sample flight options ready"
                      : "Research step complete",
          });
          continue;
        }

        if (type === "text-delta" && payload.text) {
          if (!writingStarted) {
            writingStarted = true;
            await send({ type: "status", message: "Writing recommendations…" });
          }
          agentReply += payload.text;
          await send({ type: "text", text: payload.text });
        }
      }

      const fullOutput = await stream.getFullOutput();
      if (!agentReply) {
        agentReply = fullOutput.text || "Here are curated recommendations for your trip.";
      }
      if (!reasoningText && fullOutput.reasoningText) {
        reasoningText = fullOutput.reasoningText;
      }

      const extracted = extractToolArtifacts(fullOutput);
      for (const activity of extracted.activities) {
        await rememberActivity(activity);
      }
      rememberSources(extracted.webSources);
    } catch (agentError: any) {
      console.warn("Mastra agent execution warning:", agentError.message);
      agentReply = `I ran into a hiccup reaching the AI model (${agentError.message}), so here are top stored recommendations for ${destination || "your trip"} that you can tap to explore.`;
      await send({ type: "text", text: agentReply });
    }
  } else {
    agentReply =
      "[TravelConcierge] Set OPENROUTER_API_KEY in .env or SST secrets to activate live AI planning. Meanwhile, explore these stored experiences below!";
    await send({ type: "text", text: agentReply });
  }

  if (recommendedActivities.length === 0 && destination) {
    const fallback = await findActivitiesForDestination(destination, 4);
    for (const activity of fallback) {
      await rememberActivity(activity);
    }
  }

  const payload: ChatSuccessPayload = {
    reply: agentReply,
    agent: "TravelConcierge",
    provider,
    model: status.activeModel,
    webSearchProvider: status.webSearchProvider,
    googlePlacesEnabled: status.googlePlaces,
    activities: recommendedActivities,
    webSources: webSources.slice(0, 6),
    reasoning: reasoningText || undefined,
    suggestedActions: suggestedActions(),
    timestamp: new Date().toISOString(),
  };

  await send({ type: "done", payload });
  return payload;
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

      const payload = await runTravelChat({ message, destination });
      return c.json(payload);
    } catch (error: any) {
      return c.json({ error: error.message || "Failed to process chat message" }, 500);
    }
  });

  // Streaming concierge: research/thinking events, then tokens, then saved picks
  app.post("/api/chat/stream", async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const { message, destination } = body ?? {};

    if (!message) {
      return c.json({ error: "Message is required" }, 400);
    }

    c.header("Cache-Control", "no-cache, no-transform");
    c.header("X-Accel-Buffering", "no");

    return streamSSE(c, async (stream) => {
      try {
        await runTravelChat({
          message,
          destination,
          emit: async (event) => {
            await stream.writeSSE({
              event: event.type,
              data: JSON.stringify(event),
            });
          },
        });
      } catch (error: any) {
        await stream.writeSSE({
          event: "error",
          data: JSON.stringify({
            type: "error",
            error: error?.message || "Failed to process chat message",
          }),
        });
      }
    });
  });
}
