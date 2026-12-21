import { Mastra } from "@mastra/core";
import { travelAgent } from "./agents/travel-agent";

export const mastra = new Mastra({
  agents: {
    travelAgent,
  },
});

export { travelAgent };
export * from "./tools/flights";
export * from "./tools/itinerary";
export * from "./tools/web-search";
export * from "./tools/activities";
