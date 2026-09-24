import { Agent } from "@mastra/core/agent";
import { Resource } from "sst";
import { searchFlightsTool } from "../tools/flights";
import { createItineraryTool } from "../tools/itinerary";

// Ensure OPENAI_API_KEY is available to Mastra from SST Resource if linked
try {
  if (typeof Resource !== "undefined" && (Resource as any).OPENAI_API_KEY?.value) {
    process.env.OPENAI_API_KEY = (Resource as any).OPENAI_API_KEY.value;
  }
} catch {
  // SST Resource not available in non-SST runtime
}

export const travelAgent = new Agent({
  id: "travel-concierge",
  name: "TravelConcierge",
  instructions: `You are an elite AI Travel Concierge.
Your mission is to help travelers discover incredible destinations, find the best flights, and plan unforgettable journeys.
- When a user asks about flights, always use the searchFlights tool to check route availability and pricing.
- When a user asks for itineraries or activities, use the createItinerary tool.
- Provide actionable, welcoming, and beautifully structured recommendations.`,
  model: {
    id: "openai/gpt-4o-mini",
  },
  tools: {
    searchFlights: searchFlightsTool,
    createItinerary: createItineraryTool,
  },
});
