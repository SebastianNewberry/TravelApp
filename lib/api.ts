import { fetch as expoFetch } from "expo/fetch";
import { Platform } from "react-native";
import { getAuthCookieHeader } from "./auth-client";
import { parseSseChunk } from "./chat-stream";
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
    tripType?: "roundtrip" | "oneway";
    dateMode?: "exact" | "flexible";
  };
  resultsCount: number;
  flights: FlightOption[];
  returnFlights?: FlightOption[];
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
  reasoning?: string;
  suggestedActions: { label: string; action: string }[];
  timestamp: string;
}

export interface ChatStreamHandlers {
  onStatus?: (message: string) => void;
  onReasoning?: (text: string) => void;
  onTool?: (event: {
    id?: string;
    name: string;
    status: "start" | "end";
    label: string;
  }) => void;
  onText?: (text: string) => void;
  onActivity?: (activity: TravelActivity) => void;
}

export interface TripStop extends TravelActivity {
  visited?: boolean;
  visitedAt?: string | null;
  dayNumber?: number | null;
  tripNotes?: string | null;
}

export interface TripTrackPoint {
  id: string;
  latitude: string;
  longitude: string;
  accuracy?: string | null;
  recordedAt: string;
}

export interface TripJourney {
  tripId: string;
  tripTitle: string;
  trackingActive: boolean;
  points: { latitude: string; longitude: string }[];
}

export interface Trip {
  id: string;
  userId: string;
  title: string;
  destination: string;
  startDate?: string | null;
  endDate?: string | null;
  tripType?: "roundtrip" | "oneway" | null;
  dateMode?: "exact" | "flexible" | null;
  flexibilityDays?: number | null;
  budget?: number | null;
  status: "planning" | "booked" | "completed" | "cancelled";
  notes?: string | null;
  destinationLat?: string | null;
  destinationLng?: string | null;
  trackingActive?: boolean;
  activities?: TripStop[];
  trackPoints?: TripTrackPoint[];
  createdAt: string;
  updatedAt: string;
}

export interface TravelMapPlace {
  id: string;
  tripId: string;
  tripTitle: string;
  tripStatus: Trip["status"];
  activityId: string | null;
  title: string;
  destination: string;
  category: string;
  latitude: string;
  longitude: string;
  visited: boolean;
  dayNumber: number | null;
}

export interface TravelMapResponse {
  places: TravelMapPlace[];
  journeys?: TripJourney[];
  stats: {
    trips: number;
    mappedPlaces: number;
    visitedPlaces: number;
    citiesVisited: number;
  };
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
  tripType?: "roundtrip" | "oneway";
  dateMode?: "exact" | "flexible";
  flexibilityDays?: number;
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

async function buildChatHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "text/event-stream",
  };

  if (Platform.OS !== "web") {
    const cookie = await getAuthCookieHeader();
    if (cookie) headers.Cookie = cookie;
  }

  return headers;
}

/**
 * Stream concierge research, thinking, and tokens. Falls back to the JSON chat
 * endpoint if the server has not been updated to support streaming yet.
 */
export async function sendChatMessageStream(
  params: {
    message: string;
    sessionId?: string;
    destination?: string;
  },
  handlers: ChatStreamHandlers = {},
): Promise<ChatResponse> {
  const url = `${AI_API_BASE_URL}/api/chat/stream`;
  const headers = await buildChatHeaders();

  let response: Response;
  try {
    response = await expoFetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(params),
      credentials: Platform.OS === "web" ? "include" : "omit",
    });
  } catch {
    return sendChatMessage(params);
  }

  const contentType = response.headers.get("content-type") || "";
  if (!response.ok || !contentType.includes("text/event-stream") || !response.body) {
    if (response.status === 404 || !contentType.includes("text/event-stream")) {
      return sendChatMessage(params);
    }
    const errorBody = await response
      .json()
      .catch(() => ({ error: response.statusText }));
    throw new Error(errorBody.error || `Request failed with status ${response.status}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalPayload: ChatResponse | null = null;

  const applyEvent = (event: ReturnType<typeof parseSseChunk>["events"][number]) => {
    if (event.type === "status") handlers.onStatus?.(event.message);
    if (event.type === "reasoning") handlers.onReasoning?.(event.text);
    if (event.type === "tool") {
      handlers.onTool?.({
        id: event.id,
        name: event.name,
        status: event.status,
        label: event.label,
      });
    }
    if (event.type === "text") handlers.onText?.(event.text);
    if (event.type === "activity") {
      handlers.onActivity?.(event.activity as TravelActivity);
    }
    if (event.type === "done") {
      finalPayload = event.payload as ChatResponse;
    }
    if (event.type === "error") {
      throw new Error(event.error || "Chat stream failed");
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parsed = parseSseChunk(buffer);
    buffer = parsed.rest;
    for (const event of parsed.events) applyEvent(event);
  }

  if (buffer.trim()) {
    const parsed = parseSseChunk(`${buffer}\n\n`);
    for (const event of parsed.events) applyEvent(event);
  }

  if (!finalPayload) {
    throw new Error("Chat stream ended before a complete reply arrived.");
  }

  return finalPayload;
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

export async function getTripById(id: string): Promise<{ trip: Trip }> {
  return apiRequest<{ trip: Trip }>(`/api/trips/${id}`);
}

export async function getTravelMap(): Promise<TravelMapResponse> {
  return apiRequest<TravelMapResponse>("/api/trips/map");
}

export async function createTrip(tripData: {
  title: string;
  destination: string;
  startDate?: string;
  endDate?: string;
  tripType?: "roundtrip" | "oneway";
  dateMode?: "exact" | "flexible";
  flexibilityDays?: number;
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

export async function startTripTracking(id: string): Promise<{ trip: Trip }> {
  return apiRequest<{ trip: Trip }>(`/api/trips/${id}/track/start`, {
    method: "POST",
  });
}

export async function stopTripTracking(id: string): Promise<{ trip: Trip }> {
  return apiRequest<{ trip: Trip }>(`/api/trips/${id}/track/stop`, {
    method: "POST",
  });
}

export async function appendTripTrackPoints(
  id: string,
  points: {
    latitude: number;
    longitude: number;
    accuracy?: number | null;
    recordedAt?: string;
  }[],
): Promise<{ points: TripTrackPoint[] }> {
  return apiRequest<{ points: TripTrackPoint[] }>(`/api/trips/${id}/track/points`, {
    method: "POST",
    body: JSON.stringify({ points }),
  });
}

export async function checkInTripLandmark(
  id: string,
  payload: {
    latitude: number;
    longitude: number;
    title?: string;
    neighborhood?: string;
  },
): Promise<{ stop: TripStop }> {
  return apiRequest<{ stop: TripStop }>(`/api/trips/${id}/check-in`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateTripStop(
  tripId: string,
  activityId: string,
  updates: {
    visited?: boolean;
    dayNumber?: number | null;
    notes?: string | null;
  },
): Promise<{
  stop: {
    activityId: string;
    visited: boolean;
    visitedAt: string | null;
    dayNumber: number | null;
    notes: string | null;
  };
}> {
  return apiRequest(`/api/trips/${tripId}/activities/${activityId}`, {
    method: "PATCH",
    body: JSON.stringify(updates),
  });
}
