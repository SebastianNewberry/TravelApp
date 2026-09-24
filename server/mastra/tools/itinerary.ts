import { createTool } from "@mastra/core/tools";
import { z } from "zod";

export const createItineraryTool = createTool({
  id: "createItinerary",
  description: "Generate a curated daily itinerary for a specified destination and duration.",
  inputSchema: z.object({
    destination: z.string().describe("Destination city or region"),
    days: z.number().optional().default(3).describe("Number of days for the trip"),
    travelStyle: z
      .string()
      .optional()
      .default("balanced")
      .describe("Travel style: luxury, budget, adventure, cultural, or foodie"),
  }),
  execute: async (input) => {
    const { destination, days = 3, travelStyle = "balanced" } = input;

    return {
      destination,
      days,
      travelStyle,
      suggestedDays: Array.from({ length: days }).map((_, i) => ({
        day: i + 1,
        theme: i === 0 ? "Arrival & Iconic Landmarks" : i === 1 ? "Cultural Deep Dive & Food" : "Hidden Gems & Departure",
        morning: `Explore key architectural sights and historic districts in ${destination}.`,
        afternoon: `Visit renowned cultural venues or local markets. Enjoy local specialties tailored for a ${travelStyle} travel style.`,
        evening: `Scenic sunset viewpoint followed by dining at top-reviewed local restaurants.`,
      })),
    };
  },
});
