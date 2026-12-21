import { getBraveSearchApiKey } from "./secrets";

export interface BraveSearchResult {
  title: string;
  url: string;
  description: string;
  hostname: string;
  age?: string;
}

export interface BraveSearchResponse {
  configured: boolean;
  query: string;
  results: BraveSearchResult[];
  message?: string;
}

const BRAVE_WEB_SEARCH_ENDPOINT = "https://api.search.brave.com/res/v1/web/search";

function extractHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function stripHtmlTags(text: string): string {
  return text.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
}

export async function searchWebWithBrave(input: {
  query: string;
  count?: number;
  freshness?: "pd" | "pw" | "pm" | "py";
}): Promise<BraveSearchResponse> {
  const apiKey = getBraveSearchApiKey();
  const cleanQuery = input.query.trim();

  if (!apiKey) {
    return {
      configured: false,
      query: cleanQuery,
      results: [],
      message:
        "BRAVE_SEARCH_API_KEY is not configured yet. Add it to .env or via `sst secret set BRAVE_SEARCH_API_KEY` to enable live web search.",
    };
  }

  const params = new URLSearchParams({
    q: cleanQuery,
    count: String(Math.min(Math.max(input.count ?? 6, 1), 10)),
    safesearch: "moderate",
    text_decorations: "false",
  });
  if (input.freshness) {
    params.set("freshness", input.freshness);
  }

  const response = await fetch(`${BRAVE_WEB_SEARCH_ENDPOINT}?${params.toString()}`, {
    method: "GET",
    headers: {
      Accept: "application/json",
      "Accept-Encoding": "gzip",
      "X-Subscription-Token": apiKey,
    },
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => response.statusText);
    throw new Error(`Brave Search error (${response.status}): ${errText.slice(0, 240)}`);
  }

  const payload = (await response.json()) as {
    web?: {
      results?: Array<{
        title?: string;
        url?: string;
        description?: string;
        age?: string;
      }>;
    };
  };

  const rawResults = payload?.web?.results ?? [];
  const results: BraveSearchResult[] = rawResults
    .filter((item): item is { title: string; url: string; description?: string; age?: string } =>
      Boolean(item?.url && item?.title),
    )
    .map((item) => ({
      title: stripHtmlTags(item.title),
      url: item.url,
      description: stripHtmlTags(item.description || ""),
      hostname: extractHostname(item.url),
      age: item.age,
    }));

  return {
    configured: true,
    query: cleanQuery,
    results,
  };
}
