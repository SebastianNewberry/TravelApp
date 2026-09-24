import { createTool } from "@mastra/core/tools";
import { z } from "zod";

export const searchFlightsTool = createTool({
  id: "searchFlights",
  description: "Search for available airline flights between an origin and destination airport code.",
  inputSchema: z.object({
    origin: z.string().describe("3-letter IATA airport code of origin, e.g. JFK"),
    destination: z.string().describe("3-letter IATA airport code of destination, e.g. CDG"),
    departureDate: z.string().describe("Departure date in YYYY-MM-DD format"),
    passengers: z.number().optional().default(1).describe("Number of passengers"),
  }),
  execute: async (input) => {
    const { origin, destination, departureDate, passengers = 1 } = input;

    const sampleAirlines = [
      { code: "DL", name: "Delta Air Lines" },
      { code: "AF", name: "Air France" },
      { code: "UA", name: "United Airlines" },
      { code: "BA", name: "British Airways" },
    ];

    const flights = sampleAirlines.map((airline, idx) => {
      const basePrice = 280 + idx * 75;
      return {
        id: `fl-${airline.code.toLowerCase()}-${Date.now()}-${idx}`,
        airline: airline.name,
        airlineCode: airline.code,
        flightNumber: `${airline.code} ${200 + idx * 15}`,
        origin: origin.toUpperCase(),
        destination: destination.toUpperCase(),
        departureTime: `${departureDate}T${String(8 + idx * 3).padStart(2, "0")}:00:00Z`,
        arrivalTime: `${departureDate}T${String(14 + idx * 3).padStart(2, "0")}:30:00Z`,
        duration: "7h 30m",
        stops: idx === 0 ? "Nonstop" : "1 stop",
        price: basePrice,
        currency: "USD",
        passengers,
      };
    });

    return {
      query: { origin, destination, departureDate, passengers },
      resultsCount: flights.length,
      flights,
    };
  },
});
