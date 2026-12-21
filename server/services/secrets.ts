import { Resource } from "sst";

function readSstSecret(name: string): string | undefined {
  try {
    if (typeof Resource !== "undefined" && (Resource as any)[name]?.value) {
      const value = String((Resource as any)[name].value).trim();
      return value.length > 0 ? value : undefined;
    }
  } catch {
    // SST Resource not available outside SST Lambda / sst dev
  }
  return undefined;
}

export function getOpenRouterApiKey(): string | undefined {
  return readSstSecret("OPENROUTER_API_KEY") || process.env.OPENROUTER_API_KEY?.trim() || undefined;
}

export function getOpenAiApiKey(): string | undefined {
  return readSstSecret("OPENAI_API_KEY") || process.env.OPENAI_API_KEY?.trim() || undefined;
}

export function getParallelApiKey(): string | undefined {
  return readSstSecret("PARALLEL_API_KEY") || process.env.PARALLEL_API_KEY?.trim() || undefined;
}

export function getBraveSearchApiKey(): string | undefined {
  return (
    readSstSecret("BRAVE_SEARCH_API_KEY") ||
    process.env.BRAVE_SEARCH_API_KEY?.trim() ||
    process.env.BRAVE_API_KEY?.trim() ||
    undefined
  );
}

export function getGooglePlacesApiKey(): string | undefined {
  return (
    readSstSecret("GOOGLE_PLACES_API_KEY") ||
    process.env.GOOGLE_PLACES_API_KEY?.trim() ||
    process.env.GOOGLE_MAPS_API_KEY?.trim() ||
    undefined
  );
}

export function getOpenRouterModelId(): string {
  const configured = process.env.OPENROUTER_MODEL?.trim();
  if (configured) {
    return configured.startsWith("openrouter/") ? configured : `openrouter/${configured}`;
  }
  return "openrouter/openai/gpt-4o-mini";
}
