import { Hono } from "hono";
import { handle } from "hono/aws-lambda";
import { cors } from "hono/cors";
import { auth } from "./auth";
import { db, trip, chatSession, chatMessage, flightSearch } from "./db";
import { desc, eq } from "drizzle-orm";

const app = new Hono();

// Enable CORS for mobile app and web requests
app.use(
  "*",
  cors({
    origin: (origin) => origin || "*",
    allowHeaders: ["Content-Type", "Authorization", "Cookie"],
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"],
    credentials: true,
  }),
);

// Health check endpoint
app.get("/", (c) => {
  return c.json({
    status: "ok",
    app: "TravelApp API",
    version: "1.0.0",
    time: new Date().toISOString(),
  });
});

app.get("/api/health", (c) => {
  return c.json({ status: "healthy", timestamp: Date.now() });
});

// Better Auth API route handler
app.on(["POST", "GET"], "/api/auth/*", (c) => {
  return auth.handler(c.req.raw);
});

// -------------------------------------------------------------
// Travel & Trips API Endpoints
// -------------------------------------------------------------

// List trips (or filter by user)
app.get("/api/trips", async (c) => {
  try {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session?.user?.id) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const trips = await db
      .select()
      .from(trip)
      .where(eq(trip.userId, session.user.id))
      .orderBy(desc(trip.createdAt));

    return c.json({ trips });
  } catch (error: any) {
    return c.json({ error: error.message || "Failed to fetch trips" }, 500);
  }
});

// Create new trip
app.post("/api/trips", async (c) => {
  try {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session?.user?.id) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const body = await c.req.json();
    const { title, destination, startDate, endDate, budget, notes } = body;

    if (!title || !destination) {
      return c.json({ error: "Title and destination are required" }, 400);
    }

    const [newTrip] = await db
      .insert(trip)
      .values({
        userId: session.user.id,
        title,
        destination,
        startDate,
        endDate,
        budget,
        notes,
      })
      .returning();

    return c.json({ trip: newTrip }, 201);
  } catch (error: any) {
    return c.json({ error: error.message || "Failed to create trip" }, 500);
  }
});

// Flight Search endpoint
app.post("/api/flights/search", async (c) => {
  try {
    const body = await c.req.json();
    const { origin, destination, departureDate, returnDate, passengers = 1 } = body;

    if (!origin || !destination || !departureDate) {
      return c.json({ error: "origin, destination, and departureDate are required" }, 400);
    }

    // Mock realistic flight search results with pricing & airline details
    const sampleAirlines = [
      { code: "DL", name: "Delta Air Lines" },
      { code: "UA", name: "United Airlines" },
      { code: "AA", name: "American Airlines" },
      { code: "B6", name: "JetBlue Airways" },
    ];

    const flights = sampleAirlines.map((airline, idx) => {
      const basePrice = 240 + idx * 65 + (Math.floor(Math.random() * 80));
      return {
        id: `fl-${airline.code.toLowerCase()}-${Date.now()}-${idx}`,
        airline: airline.name,
        airlineCode: airline.code,
        flightNumber: `${airline.code} ${100 + idx * 12}`,
        origin: origin.toUpperCase(),
        destination: destination.toUpperCase(),
        departureTime: `${departureDate}T${String(8 + idx * 3).padStart(2, "0")}:00:00Z`,
        arrivalTime: `${departureDate}T${String(12 + idx * 3).padStart(2, "0")}:30:00Z`,
        duration: "4h 30m",
        stops: idx === 0 ? "Nonstop" : "1 stop",
        price: basePrice,
        currency: "USD",
        passengers,
      };
    });

    return c.json({
      query: { origin, destination, departureDate, returnDate, passengers },
      resultsCount: flights.length,
      flights,
    });
  } catch (error: any) {
    return c.json({ error: error.message || "Failed to search flights" }, 500);
  }
});

// AI Travel Chat Assistant endpoint powered by Mastra Agent
app.post("/api/chat", async (c) => {
  try {
    const body = await c.req.json();
    const { message, destination } = body;

    if (!message) {
      return c.json({ error: "Message is required" }, 400);
    }

    let agentReply: string;
    let toolResults: any[] = [];

    // Check if OPENAI_API_KEY is configured for live Mastra agent execution
    if (process.env.OPENAI_API_KEY) {
      try {
        const { travelAgent } = await import("./mastra");
        const prompt = destination
          ? `User is planning a trip to ${destination}. Request: ${message}`
          : message;

        const response = await travelAgent.generate([
          { role: "user", content: prompt },
        ]);
        agentReply = response.text || "I have analyzed your travel request.";
        if (response.toolResults) {
          toolResults = response.toolResults;
        }
      } catch (agentError: any) {
        console.warn("Mastra agent execution warning:", agentError.message);
        agentReply = `I'd love to help you plan your journey to ${destination || "your destination"}! Regarding "${message}": I can prepare complete flight options, hotel suggestions, and day-by-day itineraries.`;
      }
    } else {
      agentReply = `[Mastra Concierge] Planning for: ${destination || "your destination"}. To activate live LLM generation, set your OPENAI_API_KEY via 'sst secret set' or in .env.`;
    }

    return c.json({
      reply: agentReply,
      agent: "TravelConcierge",
      toolResults,
      suggestedActions: [
        { label: "Search Flights", action: "search_flights" },
        { label: "Explore Hotels", action: "explore_hotels" },
        { label: "Create Itinerary", action: "create_itinerary" },
      ],
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    return c.json({ error: error.message || "Failed to process chat message" }, 500);
  }
});

// Export Lambda handler for SST Ion Function deployment
export const handler = handle(app);
export default app;
