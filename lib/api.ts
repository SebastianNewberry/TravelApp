import { Platform } from "react-native";
import { getAuthCookieHeader } from "./auth-client";
import { AI_API_BASE_URL, API_BASE_URL } from "./config";

export { AI_API_BASE_URL, API_BASE_URL };

export type ActivityCategory =
  | "event"
  | "activity"
  | "food"
  | "landmark"
  | "nightlife"
  | "day-trip"
  | "stay";

export interface WebSource {
  title: string;
  url: string;
  description: string;
  hostname: string;
  age?: string;
}

export interface TravelActivity {
  id: string;
  slug: string;
  title: string;
  category: ActivityCategory;
  destination: string;
  neighborhood?: string | null;
  summary: string;
  description: string;
  highlights: string[];
  bestTime?: string | null;
  duration?: string | null;
  priceRange?: string | null;
  address?: string | null;
  imageUrl?: string | null;
  googlePlaceId?: string | null;
  latitude?: string | null;
  longitude?: string | null;
  websiteUrl?: string | null;
  bookingUrl?: string | null;
  rating?: string | null;
  tags: string[];
  source: string;
  webSnippets: WebSource[];
  createdAt: string;
  updatedAt: string;
}

export interface FlightOption {
  id: string;
  airline: string;
  airlineCode: string;
  flightNumber: string;
  origin: string;
  destination: string;
  departureTime: string;
  arrivalTime: string;
  duration: string;
  stops: string;
  price: number;
  currency: string;
  passengers: number;
}

export interface FlightSearchResponse {
  query: {
    origin: string;
    destination: string;
    departureDate: string;
    returnDate?: string;
    passengers: number;
  };
  resultsCount: number;
  flights: FlightOption[];
}

export interface ChatResponse {
  reply: string;
  agent?: string;
  provider?: string;
  model?: string | null;
  webSearchProvider?: "parallel" | "brave" | null;
  googlePlacesEnabled?: boolean;
  activities?: TravelActivity[];
  webSources?: WebSource[];
  suggestedActions: { label: string; action: string }[];
  timestamp: string;
}

export interface Trip {
  id: string;
  userId: string;
  title: string;
  destination: string;
  startDate?: string | null;
  endDate?: string | null;
  budget?: number | null;
  status: "planning" | "booked" | "completed" | "cancelled";
  notes?: string | null;
  activities?: TravelActivity[];
  createdAt: string;
  updatedAt: string;
}

export interface HealthResponse {
  status: string;
  timestamp: number;
  runtime?: string;
  integrations?: {
    openrouter: boolean;
    openai: boolean;
    parallelSearch: boolean;
    braveSearch: boolean;
    webSearchProvider: "parallel" | "brave" | null;
    googlePlaces: boolean;
    activeModel: string | null;
  };
}

/**
 * Generic API request wrapper that forwards Better Auth cookies on native and web
 */
export async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {},
  baseUrl: string = API_BASE_URL,
): Promise<T> {
  const url = `${baseUrl}${endpoint.startsWith("/") ? "" : "/"}${endpoint}`;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...((options.headers as Record<string, string>) || {}),
  };

  if (Platform.OS !== "web") {
    const cookie = await getAuthCookieHeader();
    if (cookie) {
      headers.Cookie = cookie;
    }
  }

  const response = await fetch(url, {
    ...options,
    headers,
    credentials: Platform.OS === "web" ? "include" : "omit",
  });

  if (!response.ok) {
    const errorBody = await response
      .json()
      .catch(() => ({ error: response.statusText }));
    throw new Error(
      errorBody.error || `Request failed with status ${response.status}`,
    );
  }

  return response.json();
}

export async function checkBackendHealth(): Promise<{
  ok: boolean;
  latencyMs: number;
  data?: HealthResponse;
  error?: string;
}> {
  const start = Date.now();
  try {
    const data = await apiRequest<HealthResponse>("/api/health");
    return {
      ok: true,
      latencyMs: Date.now() - start,
      data,
    };
  } catch (err: any) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      error: err?.message || "Unable to reach server",
    };
  }
}

export async function checkAiBackendHealth(): Promise<{
  ok: boolean;
  latencyMs: number;
  data?: HealthResponse;
  error?: string;
}> {
  const start = Date.now();
  try {
    const data = await apiRequest<HealthResponse>(
      "/api/ai/health",
      {},
      AI_API_BASE_URL,
    );
    return {
      ok: true,
      latencyMs: Date.now() - start,
      data,
    };
  } catch (err: any) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      error: err?.message || "Unable to reach AI server",
    };
  }
}

export async function searchFlights(params: {
  origin: string;
  destination: string;
  departureDate: string;
  returnDate?: string;
  passengers?: number;
}): Promise<FlightSearchResponse> {
  return apiRequest<FlightSearchResponse>("/api/flights/search", {
    method: "POST",
    body: JSON.stringify(params),
  });
}

/**
 * Chat with AI travel assistant — routes to the dedicated long-timeout AI Lambda when deployed
 */
export async function sendChatMessage(params: {
  message: string;
  sessionId?: string;
  destination?: string;
}): Promise<ChatResponse> {
  return apiRequest<ChatResponse>(
    "/api/chat",
    {
      method: "POST",
      body: JSON.stringify(params),
    },
    AI_API_BASE_URL,
  );
}

export async function getActivities(params?: {
  destination?: string;
  category?: string;
  search?: string;
}): Promise<{ activities: TravelActivity[] }> {
  const query = new URLSearchParams();
  if (params?.destination) query.set("destination", params.destination);
  if (params?.category) query.set("category", params.category);
  if (params?.search) query.set("search", params.search);
  const qs = query.toString();
  return apiRequest<{ activities: TravelActivity[] }>(
    `/api/activities${qs ? `?${qs}` : ""}`,
  );
}

export async function getActivityById(
  id: string,
): Promise<{ activity: TravelActivity }> {
  return apiRequest<{ activity: TravelActivity }>(`/api/activities/${id}`);
}

/**
 * Enrich an activity with Parallel Web Search + Google Places photo — routes to AI Lambda
 */
export async function enrichActivityWithWebSearch(id: string): Promise<{
  activity: TravelActivity;
  searchConfigured: boolean;
  searchProvider: "parallel" | "brave" | "none";
  resultsCount: number;
  photoRefreshed: boolean;
  message?: string;
}> {
  return apiRequest(
    `/api/activities/${id}/enrich`,
    {
      method: "POST",
    },
    AI_API_BASE_URL,
  );
}

export async function getTrips(): Promise<{ trips: Trip[] }> {
  return apiRequest<{ trips: Trip[] }>("/api/trips");
}

export async function createTrip(tripData: {
  title: string;
  destination: string;
  startDate?: string;
  endDate?: string;
  budget?: number;
  notes?: string;
}): Promise<{ trip: Trip }> {
  return apiRequest<{ trip: Trip }>("/api/trips", {
    method: "POST",
    body: JSON.stringify(tripData),
  });
}

export async function updateTripStatus(
  id: string,
  status: Trip["status"],
): Promise<{ trip: Trip }> {
  return apiRequest<{ trip: Trip }>(`/api/trips/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}

export async function deleteTrip(id: string): Promise<{ deleted: boolean }> {
  return apiRequest<{ deleted: boolean }>(`/api/trips/${id}`, {
    method: "DELETE",
  });
}

export async function attachActivityToTrip(
  tripId: string,
  activityId: string,
): Promise<{ attached: boolean; alreadyAttached?: boolean }> {
  return apiRequest(`/api/trips/${tripId}/activities`, {
    method: "POST",
    body: JSON.stringify({ activityId }),
  });
}

export async function detachActivityFromTrip(
  tripId: string,
  activityId: string,
): Promise<{ removed: boolean }> {
  return apiRequest(`/api/trips/${tripId}/activities/${activityId}`, {
    method: "DELETE",
  });
}
