export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:3000";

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
  suggestedActions: Array<{ label: string; action: string }>;
  timestamp: string;
}

export interface Trip {
  id: string;
  userId: string;
  title: string;
  destination: string;
  startDate?: string;
  endDate?: string;
  budget?: number;
  status: "planning" | "booked" | "completed" | "cancelled";
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Generic API request wrapper
 */
export async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {},
): Promise<T> {
  const url = `${API_BASE_URL}${endpoint.startsWith("/") ? "" : "/"}${endpoint}`;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...((options.headers as Record<string, string>) || {}),
  };

  const response = await fetch(url, {
    ...options,
    headers,
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({ error: response.statusText }));
    throw new Error(errorBody.error || `Request failed with status ${response.status}`);
  }

  return response.json();
}

/**
 * Search flights using backend API
 */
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
 * Chat with AI travel assistant
 */
export async function sendChatMessage(params: {
  message: string;
  sessionId?: string;
  destination?: string;
}): Promise<ChatResponse> {
  return apiRequest<ChatResponse>("/api/chat", {
    method: "POST",
    body: JSON.stringify(params),
  });
}

/**
 * Fetch trips for authenticated user
 */
export async function getTrips(): Promise<{ trips: Trip[] }> {
  return apiRequest<{ trips: Trip[] }>("/api/trips");
}

/**
 * Create a new trip
 */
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
