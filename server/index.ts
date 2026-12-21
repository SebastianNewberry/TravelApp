import { Hono } from "hono";
import { handle } from "hono/aws-lambda";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { and, desc, eq, inArray } from "drizzle-orm";
import { auth } from "./auth";
import { db, travelActivity, trip, tripActivity } from "./db";
import {
  getActivityById,
  listActivities,
  serializeActivityRow,
  upsertActivity,
  type ActivityRecord,
} from "./services/activities";
import { getIntegrationsStatus, registerAiRoutes } from "./routes/ai";
import { resolveCorsOrigin } from "./services/cors";

const app = new Hono();

// Request logger for instant terminal visibility
app.use("*", logger());

// Enable CORS for CloudFront web app, Expo Go, standalone mobile app, and local dev
app.use(
  "*",
  cors({
    origin: (origin) => resolveCorsOrigin(origin),
    allowHeaders: ["Content-Type", "Authorization", "Cookie"],
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"],
    credentials: true,
  }),
);

// Health check & integration status endpoint
app.get("/", (c) => {
  return c.json({
    status: "ok",
    app: "TravelApp API",
    version: "2.0.0",
    time: new Date().toISOString(),
  });
});

app.get("/api/health", (c) => {
  return c.json({
    status: "healthy",
    timestamp: Date.now(),
    integrations: getIntegrationsStatus(),
  });
});

// Better Auth API route handler
app.on(["POST", "GET"], "/api/auth/*", (c) => {
  return auth.handler(c.req.raw);
});

// -------------------------------------------------------------
// Travel & Trips API Endpoints
// -------------------------------------------------------------

// List trips for authenticated user (including linked activities)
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

    if (trips.length === 0) {
      return c.json({ trips: [] });
    }

    const tripIds = trips.map((t) => t.id);
    const links = await db
      .select({
        tripId: tripActivity.tripId,
        dayNumber: tripActivity.dayNumber,
        activity: travelActivity,
      })
      .from(tripActivity)
      .innerJoin(travelActivity, eq(tripActivity.activityId, travelActivity.id))
      .where(inArray(tripActivity.tripId, tripIds))
      .orderBy(desc(tripActivity.createdAt));

    const activitiesByTrip = new Map<string, ActivityRecord[]>();
    for (const row of links) {
      const list = activitiesByTrip.get(row.tripId) ?? [];
      list.push(serializeActivityRow(row.activity));
      activitiesByTrip.set(row.tripId, list);
    }

    const enrichedTrips = trips.map((t) => ({
      ...t,
      activities: activitiesByTrip.get(t.id) ?? [],
    }));

    return c.json({ trips: enrichedTrips });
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

    return c.json({ trip: { ...newTrip, activities: [] } }, 201);
  } catch (error: any) {
    return c.json({ error: error.message || "Failed to create trip" }, 500);
  }
});

// Update trip status
app.patch("/api/trips/:id", async (c) => {
  try {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session?.user?.id) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const id = c.req.param("id");
    const body = await c.req.json();
    const validStatuses = ["planning", "booked", "completed", "cancelled"];
    if (!validStatuses.includes(body.status)) {
      return c.json({ error: "Invalid trip status" }, 400);
    }

    const [updatedTrip] = await db
      .update(trip)
      .set({ status: body.status, updatedAt: new Date() })
      .where(and(eq(trip.id, id), eq(trip.userId, session.user.id)))
      .returning();

    if (!updatedTrip) {
      return c.json({ error: "Trip not found" }, 404);
    }

    return c.json({ trip: updatedTrip });
  } catch (error: any) {
    return c.json({ error: error.message || "Failed to update trip" }, 500);
  }
});

// Delete a trip
app.delete("/api/trips/:id", async (c) => {
  try {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session?.user?.id) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const id = c.req.param("id");
    const deleted = await db
      .delete(trip)
      .where(and(eq(trip.id, id), eq(trip.userId, session.user.id)))
      .returning({ id: trip.id });

    if (deleted.length === 0) {
      return c.json({ error: "Trip not found" }, 404);
    }

    return c.json({ deleted: true });
  } catch (error: any) {
    return c.json({ error: error.message || "Failed to delete trip" }, 500);
  }
});

// Attach an activity/event to a trip
app.post("/api/trips/:tripId/activities", async (c) => {
  try {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session?.user?.id) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const tripId = c.req.param("tripId");
    const body = await c.req.json();
    const { activityId, dayNumber, notes } = body;

    if (!activityId) {
      return c.json({ error: "activityId is required" }, 400);
    }

    const ownedTrip = await db
      .select({ id: trip.id })
      .from(trip)
      .where(and(eq(trip.id, tripId), eq(trip.userId, session.user.id)))
      .limit(1);

    if (ownedTrip.length === 0) {
      return c.json({ error: "Trip not found" }, 404);
    }

    const existingLink = await db
      .select({ id: tripActivity.id })
      .from(tripActivity)
      .where(
        and(
          eq(tripActivity.tripId, tripId),
          eq(tripActivity.activityId, activityId),
        ),
      )
      .limit(1);

    if (existingLink.length > 0) {
      return c.json({ attached: true, alreadyAttached: true });
    }

    const [created] = await db
      .insert(tripActivity)
      .values({
        tripId,
        activityId,
        dayNumber: typeof dayNumber === "number" ? dayNumber : undefined,
        notes,
      })
      .returning();

    return c.json({ attached: true, link: created }, 201);
  } catch (error: any) {
    return c.json({ error: error.message || "Failed to attach activity" }, 500);
  }
});

// Detach an activity/event from a trip
app.delete("/api/trips/:tripId/activities/:activityId", async (c) => {
  try {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session?.user?.id) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const tripId = c.req.param("tripId");
    const activityId = c.req.param("activityId");

    const ownedTrip = await db
      .select({ id: trip.id })
      .from(trip)
      .where(and(eq(trip.id, tripId), eq(trip.userId, session.user.id)))
      .limit(1);

    if (ownedTrip.length === 0) {
      return c.json({ error: "Trip not found" }, 404);
    }

    await db
      .delete(tripActivity)
      .where(
        and(
          eq(tripActivity.tripId, tripId),
          eq(tripActivity.activityId, activityId),
        ),
      );

    return c.json({ removed: true });
  } catch (error: any) {
    return c.json({ error: error.message || "Failed to remove activity" }, 500);
  }
});

// -------------------------------------------------------------
// Events & Activities Catalog API Endpoints (Postgres-backed)
// -------------------------------------------------------------

app.get("/api/activities", async (c) => {
  try {
    const destination = c.req.query("destination");
    const category = c.req.query("category");
    const search = c.req.query("search");
    const activities = await listActivities({ destination, category, search });
    return c.json({ activities });
  } catch (error: any) {
    return c.json({ error: error.message || "Failed to fetch activities" }, 500);
  }
});

app.get("/api/activities/:id", async (c) => {
  try {
    const id = c.req.param("id");
    const activity = await getActivityById(id);
    if (!activity) {
      return c.json({ error: "Activity not found" }, 404);
    }
    return c.json({ activity });
  } catch (error: any) {
    return c.json({ error: error.message || "Failed to fetch activity" }, 500);
  }
});

app.post("/api/activities", async (c) => {
  try {
    const body = await c.req.json();
    if (!body?.title || !body?.destination || !body?.summary) {
      return c.json(
        { error: "title, destination, and summary are required" },
        400,
      );
    }
    const activity = await upsertActivity({
      ...body,
      description: body.description || body.summary,
    });
    return c.json({ activity }, 201);
  } catch (error: any) {
    return c.json({ error: error.message || "Failed to save activity" }, 500);
  }
});

// -------------------------------------------------------------
// Flight Search Endpoint
// -------------------------------------------------------------
app.post("/api/flights/search", async (c) => {
  try {
    const body = await c.req.json();
    const { origin, destination, departureDate, returnDate, passengers = 1 } = body;

    if (!origin || !destination || !departureDate) {
      return c.json({ error: "origin, destination, and departureDate are required" }, 400);
    }

    const sampleAirlines = [
      { code: "DL", name: "Delta Air Lines" },
      { code: "UA", name: "United Airlines" },
      { code: "AA", name: "American Airlines" },
      { code: "B6", name: "JetBlue Airways" },
    ];

    const flights = sampleAirlines.map((airline, idx) => {
      const basePrice = 240 + idx * 65 + Math.floor(Math.random() * 80);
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

// Also mount AI routes on the main server so local `npm run server:dev` handles everything on :3000.
// In AWS SST deployment, clients send AI traffic to the dedicated long-timeout `AiApi` Lambda URL.
registerAiRoutes(app);

// Export Lambda handler for SST Ion Function deployment
export const handler = handle(app);
export default app;
