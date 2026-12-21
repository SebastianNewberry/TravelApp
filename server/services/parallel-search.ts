import { searchWebWithBrave, type BraveSearchResult } from "./brave-search";
import { getParallelApiKey } from "./secrets";

export type WebSearchResult = BraveSearchResult;

export interface LiveWebSearchResponse {
  configured: boolean;
  provider: "parallel" | "brave" | "none";
  query: string;
  results: WebSearchResult[];
  summary?: string;
  message?: string;
}

const PARALLEL_SEARCH_URL = "https://api.parallel.ai/v1/search";
const MAX_EXCERPT_CHARS = 420;

function extractHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function keywordQuery(text: string): string {
  return text
    .replace(/[^\w\s.-]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 7)
    .join(" ");
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

/**
 * Live web search using Parallel API (same pattern as thesivestdashboard).
 */
export async function searchWebWithParallel(input: {
  query: string;
  focus?: string;
  count?: number;
}): Promise<LiveWebSearchResponse> {
  const apiKey = getParallelApiKey();
  const cleanQuery = input.query.trim();

  if (!apiKey) {
    return {
      configured: false,
      provider: "none",
      query: cleanQuery,
      results: [],
      message:
        "PARALLEL_API_KEY is not configured. Add it to .env or via `sst secret set PARALLEL_API_KEY`.",
    };
  }

  const primary = keywordQuery(cleanQuery) || cleanQuery.slice(0, 80);
  const secondary = input.focus ? keywordQuery(input.focus) : "";
  const searchQueries = [primary, secondary].filter(
    (q, idx, all) => q.length > 0 && all.indexOf(q) === idx,
  );

  const objective = [
    `Find current, trustworthy travel information, events, venues, opening hours, and official pages for: ${cleanQuery}`,
    input.focus ? `Focus: ${input.focus.trim()}` : "",
    "Prefer official venue websites, tourism boards, and reputable local guides.",
  ]
    .filter(Boolean)
    .join("\n");

  const response = await fetch(PARALLEL_SEARCH_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
    },
    body: JSON.stringify({
      objective,
      search_queries: searchQueries,
      mode: "fast",
    }),
    signal: AbortSignal.timeout(30_000),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => response.statusText);
    throw new Error(`Parallel search failed (${response.status}): ${body.slice(0, 240)}`);
  }

  const payload = asRecord(await response.json());
  const rawResults = Array.isArray(payload?.results) ? payload.results : [];
  const limit = Math.min(Math.max(input.count ?? 6, 1), 10);

  const results: WebSearchResult[] = [];
  const seen = new Set<string>();

  for (const item of rawResults) {
    const row = asRecord(item);
    const url = typeof row?.url === "string" ? row.url.trim() : "";
    if (!url || seen.has(url)) continue;
    seen.add(url);

    const title =
      typeof row?.title === "string" && row.title.trim().length > 0
        ? row.title.trim()
        : extractHostname(url);

    const publishDate =
      typeof row?.publish_date === "string" ? row.publish_date : undefined;

    const excerpts = Array.isArray(row?.excerpts)
      ? row.excerpts
          .filter((e): e is string => typeof e === "string")
          .map((e) => e.replace(/\s+/g, " ").trim())
          .filter(Boolean)
      : [];

    const joined = excerpts.slice(0, 2).join(" ");
    const description =
      joined.length > MAX_EXCERPT_CHARS
        ? `${joined.slice(0, MAX_EXCERPT_CHARS)}…`
        : joined;

    results.push({
      title,
      url,
      description,
      hostname: extractHostname(url),
      age: publishDate,
    });

    if (results.length >= limit) break;
  }

  return {
    configured: true,
    provider: "parallel",
    query: cleanQuery,
    results,
  };
}

/**
 * Unified live web search: uses Parallel Search first, falling back to Brave Search if configured.
 */
export async function searchWebLive(input: {
  query: string;
  focus?: string;
  count?: number;
}): Promise<LiveWebSearchResponse> {
  if (getParallelApiKey()) {
    return searchWebWithParallel(input);
  }

  const brave = await searchWebWithBrave({
    query: input.query,
    count: input.count ?? 6,
  });

  if (brave.configured) {
    return {
      configured: true,
      provider: "brave",
      query: brave.query,
      results: brave.results,
    };
  }

  return {
    configured: false,
    provider: "none",
    query: input.query.trim(),
    results: [],
    message:
      "No web search key configured. Add PARALLEL_API_KEY (recommended) or BRAVE_SEARCH_API_KEY in .env / SST secrets.",
  };
}
