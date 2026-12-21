import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { searchWebLive } from "../../services/parallel-search";

export const liveWebSearchTool = createTool({
  id: "webSearch",
  description:
    "Search the live web using Parallel Search (or Brave fallback) for real-time events, concerts, exhibitions, restaurant openings, museum hours, local guides, and official ticket URLs.",
  inputSchema: z.object({
    query: z
      .string()
      .describe(
        "Focused travel web search query, e.g. 'Paris concerts exhibitions October 2026' or 'best izakaya Shibuya Tokyo'",
      ),
    focus: z
      .string()
      .optional()
      .describe("Optional angle or detail to prioritize, e.g. 'ticket prices and opening hours'"),
    count: z
      .number()
      .min(1)
      .max(8)
      .optional()
      .default(5)
      .describe("Number of search results to return"),
  }),
  execute: async (input) => {
    return searchWebLive({
      query: input.query,
      focus: input.focus,
      count: input.count ?? 5,
    });
  },
});

export const braveWebSearchTool = liveWebSearchTool;
