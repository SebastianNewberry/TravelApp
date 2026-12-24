import { getGooglePlacesApiKey } from "./secrets";

export interface PlaceLookupResult {
  imageUrl?: string;
  googlePlaceId?: string;
  formattedAddress?: string;
  rating?: string;
  websiteUri?: string;
  latitude?: string;
  longitude?: string;
  photoSource?: "google-places" | "wikimedia";
}

const GOOGLE_PLACES_TEXT_SEARCH_URL =
  "https://places.googleapis.com/v1/places:searchText";

/**
 * Resolve a Google Places photo resource name into a direct public CDN photoUri
 * using skipHttpRedirect=true so GOOGLE_PLACES_API_KEY is never exposed to mobile clients.
 */
async function resolveGooglePlacePhotoUri(
  photoName: string,
  apiKey: string,
): Promise<string | undefined> {
  const url = `https://places.googleapis.com/v1/${photoName}/media?maxWidthPx=1200&skipHttpRedirect=true`;
  const res = await fetch(url, {
    method: "GET",
    headers: {
      "X-Goog-Api-Key": apiKey,
    },
    signal: AbortSignal.timeout(10_000),
  });

  if (!res.ok) return undefined;
  const data = (await res.json()) as { photoUri?: string };
  return data.photoUri;
}

/**
 * Primary venue lookup: Google Places API (New).
 * Returns verified photoUri, address, rating, websiteUri, placeId, and lat/lng.
 */
async function lookupWithGooglePlaces(
  query: string,
  apiKey: string,
): Promise<PlaceLookupResult | null> {
  const res = await fetch(GOOGLE_PLACES_TEXT_SEARCH_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": apiKey,
      "X-Goog-FieldMask":
        "places.id,places.displayName,places.formattedAddress,places.rating,places.websiteUri,places.location,places.photos",
    },
    body: JSON.stringify({
      textQuery: query,
      pageSize: 1,
    }),
    signal: AbortSignal.timeout(12_000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => res.statusText);
    console.warn(`Google Places lookup warning (${res.status}):`, errText.slice(0, 180));
    return null;
  }

  const data = (await res.json()) as {
    places?: Array<{
      id?: string;
      formattedAddress?: string;
      rating?: number;
      websiteUri?: string;
      location?: { latitude?: number; longitude?: number };
      photos?: Array<{ name?: string }>;
    }>;
  };

  const place = data.places?.[0];
  if (!place) return null;

  let imageUrl: string | undefined;
  const firstPhotoName = place.photos?.[0]?.name;
  if (firstPhotoName) {
    imageUrl = await resolveGooglePlacePhotoUri(firstPhotoName, apiKey).catch(
      () => undefined,
    );
  }

  return {
    imageUrl,
    googlePlaceId: place.id,
    formattedAddress: place.formattedAddress,
    rating: typeof place.rating === "number" ? place.rating.toFixed(1) : undefined,
    websiteUri: place.websiteUri,
    latitude:
      typeof place.location?.latitude === "number"
        ? String(place.location.latitude)
        : undefined,
    longitude:
      typeof place.location?.longitude === "number"
        ? String(place.location.longitude)
        : undefined,
    photoSource: imageUrl ? "google-places" : undefined,
  };
}

async function lookupWikipediaSummaryImage(pageTitle: string): Promise<string | undefined> {
  const res = await fetch(
    `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(pageTitle)}`,
    {
      method: "GET",
      headers: {
        "User-Agent": "TravelApp/2.0 (https://github.com/travelapp)",
      },
      signal: AbortSignal.timeout(8_000),
    },
  );
  if (!res.ok) return undefined;
  const data = (await res.json()) as {
    thumbnail?: { source?: string };
    originalimage?: { source?: string };
  };
  const src = data.thumbnail?.source || data.originalimage?.source;
  if (src && !src.toLowerCase().endsWith(".svg")) {
    return src;
  }
  return undefined;
}

/**
 * Free fallback photo lookup via Wikimedia / Wikipedia API.
 * Ensures landmarks and destinations still have real photography even before GOOGLE_PLACES_API_KEY is added.
 */
async function lookupWikimediaPhoto(query: string): Promise<string | undefined> {
  const params = new URLSearchParams({
    action: "query",
    generator: "search",
    gsrsearch: query,
    gsrlimit: "5",
    prop: "pageimages",
    piprop: "thumbnail",
    pithumbsize: "1000",
    format: "json",
    origin: "*",
  });

  const res = await fetch(`https://en.wikipedia.org/w/api.php?${params.toString()}`, {
    method: "GET",
    headers: {
      "User-Agent": "TravelApp/2.0 (https://github.com/travelapp)",
    },
    signal: AbortSignal.timeout(8_000),
  });

  if (!res.ok) return undefined;
  const data = (await res.json()) as {
    query?: {
      pages?: Record<
        string,
        {
          index?: number;
          thumbnail?: { source?: string; width?: number; height?: number };
        }
      >;
    };
  };

  const pages = Object.values(data.query?.pages ?? {}).sort(
    (a, b) => (a.index ?? 99) - (b.index ?? 99),
  );

  for (const page of pages) {
    const src = page.thumbnail?.source;
    if (src && !src.toLowerCase().endsWith(".svg")) {
      return src;
    }
  }
  return undefined;
}

const FALLBACK_COORDS: Record<string, { latitude: string; longitude: string }> = {
  paris: { latitude: "48.8566", longitude: "2.3522" },
  tokyo: { latitude: "35.6762", longitude: "139.6503" },
  lisbon: { latitude: "38.7223", longitude: "-9.1393" },
  rome: { latitude: "41.9028", longitude: "12.4964" },
  reykjavik: { latitude: "64.1466", longitude: "-21.9426" },
  london: { latitude: "51.5074", longitude: "-0.1278" },
  barcelona: { latitude: "41.3874", longitude: "2.1686" },
  amsterdam: { latitude: "52.3676", longitude: "4.9041" },
  "new york": { latitude: "40.7128", longitude: "-74.0060" },
  lucerne: { latitude: "47.0502", longitude: "8.3093" },
  switzerland: { latitude: "46.8182", longitude: "8.2275" },
  zurich: { latitude: "47.3769", longitude: "8.5417" },
  kyoto: { latitude: "35.0116", longitude: "135.7681" },
};

function fallbackCoords(query: string) {
  const key = query
    .toLowerCase()
    .replace(/\(.*?\)/g, "")
    .split(",")[0]
    .trim();
  return FALLBACK_COORDS[key] ?? null;
}

export async function geocodeDestination(
  destination: string,
): Promise<{ latitude: string; longitude: string } | null> {
  const query = destination.trim();
  if (!query) return null;

  const googleKey = getGooglePlacesApiKey();
  if (googleKey) {
    try {
      const result = await lookupWithGooglePlaces(query, googleKey);
      if (result?.latitude && result?.longitude) {
        return { latitude: result.latitude, longitude: result.longitude };
      }
    } catch (err: any) {
      console.warn("Destination geocode warning:", err?.message);
    }
  }

  return fallbackCoords(query);
}

export async function lookupPlaceDetailsAndPhoto(input: {
  title: string;
  destination: string;
  neighborhood?: string | null;
}): Promise<PlaceLookupResult> {
  const city = input.destination.split(",")[0].trim();
  const primaryQuery = `${input.title} ${city}`.trim();
  const googleKey = getGooglePlacesApiKey();

  if (googleKey) {
    try {
      const googleResult = await lookupWithGooglePlaces(primaryQuery, googleKey);
      if (googleResult) {
        if (googleResult.imageUrl) {
          return googleResult;
        }
        // Keep verified Google Places metadata and try Wikimedia only for a missing photo
        const fallbackImg =
          (await lookupWikimediaPhoto(primaryQuery).catch(() => undefined)) ||
          (city ? await lookupWikipediaSummaryImage(city).catch(() => undefined) : undefined);
        return {
          ...googleResult,
          imageUrl: fallbackImg,
          photoSource: fallbackImg ? "wikimedia" : undefined,
        };
      }
    } catch (err: any) {
      console.warn("Google Places lookup failed:", err?.message);
    }
  }

  // Free Wikimedia fallback when GOOGLE_PLACES_API_KEY is not set
  try {
    const shortTitle = input.title.split("&")[0].trim();
    const img =
      (await lookupWikimediaPhoto(primaryQuery)) ||
      (shortTitle !== input.title ? await lookupWikimediaPhoto(`${shortTitle} ${city}`) : undefined) ||
      (await lookupWikimediaPhoto(shortTitle)) ||
      (city ? await lookupWikipediaSummaryImage(city) : undefined);

    if (img) {
      return {
        imageUrl: img,
        photoSource: "wikimedia",
      };
    }
  } catch (err: any) {
    console.warn("Wikimedia photo fallback warning:", err?.message);
  }

  return {};
}
