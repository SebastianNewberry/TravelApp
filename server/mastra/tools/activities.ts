import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { upsertActivity } from "../../services/activities";

export const saveRecommendedActivityTool = createTool({
  id: "saveRecommendedActivity",
  description:
    "Save a specific recommended event, restaurant, landmark, museum, tour, or activity into the TravelApp PostgreSQL database so the user gets an interactive clickable card to inspect full details, hours, highlights, web links, and add it to their trip. Call this for EVERY concrete event, venue, or activity you recommend.",
  inputSchema: z.object({
    title: z.string().describe("Specific name of the event, place, restaurant, or activity"),
    category: z
      .enum(["event", "activity", "food", "landmark", "nightlife", "day-trip", "stay"])
      .default("activity")
      .describe("Category of the recommendation"),
    destination: z.string().describe("City and country, e.g. 'Paris, France'"),
    neighborhood: z.string().optional().describe("District or neighborhood name"),
    summary: z.string().describe("Crisp 1-2 sentence hook for the clickable card"),
    description: z
      .string()
      .describe("Detailed 2-4 sentence description with insider tips and what makes it special"),
    highlights: z
      .array(z.string())
      .optional()
      .describe("3-4 short bullet highlights (what not to miss, booking tip, vibe)"),
    bestTime: z.string().optional().describe("Best time of day/week/season to visit"),
    duration: z.string().optional().describe("Typical time needed, e.g. '2-3 hours'"),
    priceRange: z.string().optional().describe("Price estimate, e.g. 'Free', '$25', '$$'"),
    address: z.string().optional().describe("Street address or area"),
    websiteUrl: z
      .string()
      .optional()
      .describe("Official website or ticket link if known or found via webSearch"),
    rating: z.string().optional().describe("Estimated rating out of 5, e.g. '4.8'"),
    tags: z.array(z.string()).optional().describe("2-4 short tags, e.g. ['Art', 'Sunset', 'Local']"),
  }),
  execute: async (input) => {
    const saved = await upsertActivity({
      ...input,
      source: "ai-concierge",
    });
    return {
      saved: true,
      activity: saved,
    };
  },
});
