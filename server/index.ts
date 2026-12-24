import { Hono } from "hono";
import { handle } from "hono/aws-lambda";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { auth } from "./auth";
import { db, travelActivity, trip, tripActivity, tripTrackPoint } from "./db";
import {
  getActivityById,
  listActivities,
  serializeActivityRow,
  upsertActivity,
  type ActivityRecord,
} from "./services/activities";
import { getIntegrationsStatus, registerAiRoutes } from "./routes/ai";
import { resolveCorsOrigin } from "./services/cors";
import { geocodeDestination } from "./services/places";

type TripStop = ActivityRecord & {
  visited: boolean;
  visitedAt: string | null;
  dayNumber: number | null;
  tripNotes: string | null;
};

function serializeTripStop(row: {
  activity: typeof travelActivity.$inferSelect;
  visited: boolean;
  visitedAt: Date | null;
  dayNumber: number | null;
  notes: string | null;
}): TripStop {
  return {
    ...serializeActivityRow(row.activity),
    visited: Boolean(row.visited),
    visitedAt: row.visitedAt
      ? row.visitedAt instanceof Date
        ? row.visitedAt.toISOString()
        : String(row.visitedAt)
      : null,
    dayNumber: row.dayNumber ?? null,
    tripNotes: row.notes ?? null,
  };
}

async function loadTripStops(tripIds: string[]) {
  if (tripIds.length === 0) return new Map<string, TripStop[]>();

  const links = await db
    .select({
      tripId: tripActivity.tripId,
      dayNumber: tripActivity.dayNumber,
      notes: tripActivity.notes,
      visited: tripActivity.visited,
      visitedAt: tripActivity.visitedAt,
      activity: travelActivity,
    })
    .from(tripActivity)
    .innerJoin(travelActivity, eq(tripActivity.activityId, travelActivity.id))
    .where(inArray(tripActivity.tripId, tripIds));

  const stopsByTrip = new Map<string, TripStop[]>();
  for (const row of links) {
    const list = stopsByTrip.get(row.tripId) ?? [];
    list.push(serializeTripStop(row));
    stopsByTrip.set(row.tripId, list);
  }

  for (const [tripId, stops] of stopsByTrip) {
    stops.sort((a, b) => {
      const dayA = a.dayNumber ?? 999;
      const dayB = b.dayNumber ?? 999;
      if (dayA !== dayB) return dayA - dayB;
      return a.title.localeCompare(b.title);
    });
    stopsByTrip.set(tripId, stops);
  }

  return stopsByTrip;
}

type TrackPoint = {
  id: string;
  latitude: string;
  longitude: string;
  accuracy: string | null;
  recordedAt: string;
};

function serializeTrackPoint(row: typeof tripTrackPoint.$inferSelect): TrackPoint {
  return {
    id: row.id,
    latitude: row.latitude,
    longitude: row.longitude,
    accuracy: row.accuracy ?? null,
    recordedAt:
      row.recordedAt instanceof Date
        ? row.recordedAt.toISOString()
        : String(row.recordedAt),
  };
}

async function loadTrackPoints(tripIds: string[]) {
  if (tripIds.length === 0) return new Map<string, TrackPoint[]>();

  const rows = await db
    .select()
    .from(tripTrackPoint)
    .where(inArray(tripTrackPoint.tripId, tripIds))
    .orderBy(asc(tripTrackPoint.recordedAt));

  const pointsByTrip = new Map<string, TrackPoint[]>();
  for (const row of rows) {
    const list = pointsByTrip.get(row.tripId) ?? [];
    list.push(serializeTrackPoint(row));
    pointsByTrip.set(row.tripId, list);
  }
  return pointsByTrip;
}

async function requireOwnedTrip(userId: string, tripId: string) {
  const [tripRow] = await db
    .select()
    .from(trip)
    .where(and(eq(trip.id, tripId), eq(trip.userId, userId)))
    .limit(1);
  return tripRow ?? null;
}

function parseCoordinate(value: unknown, min: number, max: number): string | null {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return null;
  return parsed.toFixed(6);
}

async function ensureTripCoordinates(tripRow: typeof trip.$inferSelect) {
  if (tripRow.destinationLat && tripRow.destinationLng) return tripRow;
  const coords = await geocodeDestination(tripRow.destination);
  if (!coords) return tripRow;

  const [updated] = await db
    .update(trip)
    .set({
      destinationLat: coords.latitude,
      destinationLng: coords.longitude,
      updatedAt: new Date(),
    })
    .where(eq(trip.id, tripRow.id))
    .returning();

  return updated ?? tripRow;
}

const app = new Hono();

// Request logger for instant terminal visibility
app.use("*", logger());

// Enable CORS for CloudFront web app, Expo Go, standalone mobile app, and local dev
app.use(
  "*",
  cors({
    origin: (origin) => resolveCorsOrigin(origin),
    allowHeaders: ["Content-Type", "Authorization", "Cookie", "Accept"],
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

    const stopsByTrip = await loadTripStops(trips.map((t) => t.id));
    const enrichedTrips = trips.map((t) => ({
      ...t,
      activities: stopsByTrip.get(t.id) ?? [],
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
    const {
      title,
      destination,
      startDate,
      endDate,
      tripType,
      dateMode,
      flexibilityDays,
      budget,
      notes,
    } = body;

    if (!title || !destination) {
      return c.json({ error: "Title and destination are required" }, 400);
    }

    const coords = await geocodeDestination(destination).catch(() => null);

    const [newTrip] = await db
      .insert(trip)
      .values({
        userId: session.user.id,
        title,
        destination,
        startDate,
        endDate,
        tripType: tripType === "oneway" ? "oneway" : tripType === "roundtrip" ? "roundtrip" : undefined,
        dateMode: dateMode === "flexible" ? "flexible" : dateMode === "exact" ? "exact" : undefined,
        flexibilityDays:
          typeof flexibilityDays === "number" ? flexibilityDays : undefined,
        budget,
        notes,
        destinationLat: coords?.latitude,
        destinationLng: coords?.longitude,
      })
      .returning();

    return c.json({ trip: { ...newTrip, activities: [] } }, 201);
  } catch (error: any) {
    return c.json({ error: error.message || "Failed to create trip" }, 500);
  }
});

// Map pins for every saved or visited place across the traveler's trips
app.get("/api/trips/map", async (c) => {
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

    const hydratedTrips = [];
    for (const tripRow of trips) {
      hydratedTrips.push(await ensureTripCoordinates(tripRow));
    }

    const stopsByTrip = await loadTripStops(hydratedTrips.map((t) => t.id));
    const pointsByTrip = await loadTrackPoints(hydratedTrips.map((t) => t.id));
    const places = [];
    const journeys = hydratedTrips
      .map((tripRow) => ({
        tripId: tripRow.id,
        tripTitle: tripRow.title,
        trackingActive: Boolean(tripRow.trackingActive),
        points: (pointsByTrip.get(tripRow.id) ?? []).map((point) => ({
          latitude: point.latitude,
          longitude: point.longitude,
        })),
      }))
      .filter((journey) => journey.points.length > 0);

    for (const tripRow of hydratedTrips) {
      const stops = stopsByTrip.get(tripRow.id) ?? [];
      for (const stop of stops) {
        if (!stop.latitude || !stop.longitude) continue;
        places.push({
          id: `${tripRow.id}:${stop.id}`,
          tripId: tripRow.id,
          tripTitle: tripRow.title,
          tripStatus: tripRow.status,
          activityId: stop.id,
          title: stop.title,
          destination: stop.destination,
          category: stop.category,
          latitude: stop.latitude,
          longitude: stop.longitude,
          visited: stop.visited || tripRow.status === "completed",
          dayNumber: stop.dayNumber,
        });
      }

      if (tripRow.destinationLat && tripRow.destinationLng) {
        places.push({
          id: `${tripRow.id}:destination`,
          tripId: tripRow.id,
          tripTitle: tripRow.title,
          tripStatus: tripRow.status,
          activityId: null,
          title: tripRow.destination,
          destination: tripRow.destination,
          category: "destination",
          latitude: tripRow.destinationLat,
          longitude: tripRow.destinationLng,
          visited: tripRow.status === "completed",
          dayNumber: null,
        });
      }
    }

    const visitedPlaces = places.filter((place) => place.visited);
    const cities = new Set(
      visitedPlaces.map((place) => place.destination.split(",")[0].trim().toLowerCase()),
    );

    return c.json({
      places,
      journeys,
      stats: {
        trips: hydratedTrips.length,
        mappedPlaces: places.length,
        visitedPlaces: visitedPlaces.length,
        citiesVisited: cities.size,
      },
    });
  } catch (error: any) {
    return c.json({ error: error.message || "Failed to load travel map" }, 500);
  }
});

// Get a single trip with tracked itinerary stops
app.get("/api/trips/:id", async (c) => {
  try {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session?.user?.id) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const id = c.req.param("id");
    const [tripRow] = await db
      .select()
      .from(trip)
      .where(and(eq(trip.id, id), eq(trip.userId, session.user.id)))
      .limit(1);

    if (!tripRow) {
      return c.json({ error: "Trip not found" }, 404);
    }

    const hydrated = await ensureTripCoordinates(tripRow);
    const stopsByTrip = await loadTripStops([hydrated.id]);
    const pointsByTrip = await loadTrackPoints([hydrated.id]);
    return c.json({
      trip: {
        ...hydrated,
        activities: stopsByTrip.get(hydrated.id) ?? [],
        trackPoints: pointsByTrip.get(hydrated.id) ?? [],
      },
    });
  } catch (error: any) {
    return c.json({ error: error.message || "Failed to fetch trip" }, 500);
  }
});

async function setTripTracking(userId: string, tripId: string, trackingActive: boolean) {
  const [updatedTrip] = await db
    .update(trip)
    .set({ trackingActive, updatedAt: new Date() })
    .where(and(eq(trip.id, tripId), eq(trip.userId, userId)))
    .returning();
  return updatedTrip ?? null;
}

// Start recording a live GPS journey for this trip
app.post("/api/trips/:id/track/start", async (c) => {
  try {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session?.user?.id) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const updatedTrip = await setTripTracking(session.user.id, c.req.param("id"), true);
    if (!updatedTrip) {
      return c.json({ error: "Trip not found" }, 404);
    }

    return c.json({ trip: updatedTrip });
  } catch (error: any) {
    return c.json({ error: error.message || "Failed to start trip tracking" }, 500);
  }
});

// Stop recording the live GPS journey
app.post("/api/trips/:id/track/stop", async (c) => {
  try {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session?.user?.id) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const updatedTrip = await setTripTracking(session.user.id, c.req.param("id"), false);
    if (!updatedTrip) {
      return c.json({ error: "Trip not found" }, 404);
    }

    return c.json({ trip: updatedTrip });
  } catch (error: any) {
    return c.json({ error: error.message || "Failed to stop trip tracking" }, 500);
  }
});

// Append GPS breadcrumbs while a journey is being recorded
app.post("/api/trips/:id/track/points", async (c) => {
  try {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session?.user?.id) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const tripId = c.req.param("id");
    const ownedTrip = await requireOwnedTrip(session.user.id, tripId);
    if (!ownedTrip) {
      return c.json({ error: "Trip not found" }, 404);
    }
    if (!ownedTrip.trackingActive) {
      return c.json({ error: "Start tracking before recording a journey" }, 409);
    }

    const body = await c.req.json();
    const incoming = Array.isArray(body.points) ? body.points.slice(0, 40) : [];
    const values = [];

    for (const point of incoming) {
      const latitude = parseCoordinate(point?.latitude, -90, 90);
      const longitude = parseCoordinate(point?.longitude, -180, 180);
      if (!latitude || !longitude) continue;
      const recordedAt = point?.recordedAt ? new Date(point.recordedAt) : new Date();
      values.push({
        tripId,
        latitude,
        longitude,
        accuracy:
          point?.accuracy === undefined || point?.accuracy === null
            ? null
            : String(point.accuracy),
        recordedAt: Number.isNaN(recordedAt.getTime()) ? new Date() : recordedAt,
      });
    }

    if (values.length === 0) {
      return c.json({ error: "No valid track points provided" }, 400);
    }

    const inserted = await db.insert(tripTrackPoint).values(values).returning();
    return c.json({ points: inserted.map(serializeTrackPoint) }, 201);
  } catch (error: any) {
    return c.json({ error: error.message || "Failed to save track points" }, 500);
  }
});

// Drop a landmark pin at the traveler's current location
app.post("/api/trips/:id/check-in", async (c) => {
  try {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session?.user?.id) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const tripId = c.req.param("id");
    const ownedTrip = await requireOwnedTrip(session.user.id, tripId);
    if (!ownedTrip) {
      return c.json({ error: "Trip not found" }, 404);
    }

    const body = await c.req.json();
    const latitude = parseCoordinate(body.latitude, -90, 90);
    const longitude = parseCoordinate(body.longitude, -180, 180);
    if (!latitude || !longitude) {
      return c.json({ error: "A valid latitude and longitude are required" }, 400);
    }

    const title =
      typeof body.title === "string" && body.title.trim()
        ? body.title.trim().slice(0, 80)
        : "Checked-in landmark";
    const neighborhood =
      typeof body.neighborhood === "string" && body.neighborhood.trim()
        ? body.neighborhood.trim().slice(0, 80)
        : null;
    const slug = `checkin-${tripId.slice(0, 8)}-${Date.now()}`;

    const [activity] = await db
      .insert(travelActivity)
      .values({
        slug,
        title,
        category: "landmark",
        destination: ownedTrip.destination,
        neighborhood,
        summary: `Checked in during ${ownedTrip.title}.`,
        description: `A landmark recorded from your live location on ${ownedTrip.title}.`,
        latitude,
        longitude,
        source: "check-in",
        tags: JSON.stringify(["check-in", "landmark"]),
      })
      .returning();

    const [link] = await db
      .insert(tripActivity)
      .values({
        tripId,
        activityId: activity.id,
        visited: true,
        visitedAt: new Date(),
        notes: "Checked in from live location",
      })
      .returning();

    if (ownedTrip.trackingActive) {
      await db.insert(tripTrackPoint).values({
        tripId,
        latitude,
        longitude,
        recordedAt: new Date(),
      });
    }

    return c.json(
      {
        stop: serializeTripStop({
          activity,
          visited: link.visited,
          visitedAt: link.visitedAt,
          dayNumber: link.dayNumber,
          notes: link.notes,
        }),
      },
      201,
    );
  } catch (error: any) {
    return c.json({ error: error.message || "Failed to check in" }, 500);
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

// Track a stop on a trip: visited state, day number, or notes
app.patch("/api/trips/:tripId/activities/:activityId", async (c) => {
  try {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session?.user?.id) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const tripId = c.req.param("tripId");
    const activityId = c.req.param("activityId");
    const body = await c.req.json();

    const ownedTrip = await db
      .select({ id: trip.id })
      .from(trip)
      .where(and(eq(trip.id, tripId), eq(trip.userId, session.user.id)))
      .limit(1);

    if (ownedTrip.length === 0) {
      return c.json({ error: "Trip not found" }, 404);
    }

    const updates: {
      visited?: boolean;
      visitedAt?: Date | null;
      dayNumber?: number | null;
      notes?: string | null;
    } = {};

    if (typeof body.visited === "boolean") {
      updates.visited = body.visited;
      updates.visitedAt = body.visited ? new Date() : null;
    }
    if (body.dayNumber === null || typeof body.dayNumber === "number") {
      updates.dayNumber = body.dayNumber;
    }
    if (typeof body.notes === "string" || body.notes === null) {
      updates.notes = body.notes;
    }

    if (Object.keys(updates).length === 0) {
      return c.json({ error: "No tracking updates provided" }, 400);
    }

    const [updated] = await db
      .update(tripActivity)
      .set(updates)
      .where(
        and(eq(tripActivity.tripId, tripId), eq(tripActivity.activityId, activityId)),
      )
      .returning();

    if (!updated) {
      return c.json({ error: "Stop not found on this trip" }, 404);
    }

    return c.json({
      stop: {
        activityId,
        visited: updated.visited,
        visitedAt: updated.visitedAt ? updated.visitedAt.toISOString() : null,
        dayNumber: updated.dayNumber,
        notes: updated.notes,
      },
    });
  } catch (error: any) {
    return c.json({ error: error.message || "Failed to update trip stop" }, 500);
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
    const {
      origin,
      destination,
      departureDate,
      returnDate,
      passengers = 1,
      tripType,
      dateMode,
    } = body;

    if (!origin || !destination || !departureDate) {
      return c.json({ error: "origin, destination, and departureDate are required" }, 400);
    }

    const sampleAirlines = [
      { code: "DL", name: "Delta Air Lines" },
      { code: "UA", name: "United Airlines" },
      { code: "AA", name: "American Airlines" },
      { code: "B6", name: "JetBlue Airways" },
    ];

    const buildSampleFlights = (
      from: string,
      to: string,
      date: string,
      prefix: string,
    ) =>
      sampleAirlines.map((airline, idx) => {
        const basePrice = 240 + idx * 65 + Math.floor(Math.random() * 80);
        return {
          id: `fl-${prefix}-${airline.code.toLowerCase()}-${Date.now()}-${idx}`,
          airline: airline.name,
          airlineCode: airline.code,
          flightNumber: `${airline.code} ${100 + idx * 12}`,
          origin: from.toUpperCase(),
          destination: to.toUpperCase(),
          departureTime: `${date}T${String(8 + idx * 3).padStart(2, "0")}:00:00Z`,
          arrivalTime: `${date}T${String(12 + idx * 3).padStart(2, "0")}:30:00Z`,
          duration: "4h 30m",
          stops: idx === 0 ? "Nonstop" : "1 stop",
          price: basePrice,
          currency: "USD",
          passengers,
        };
      });

    const flights = buildSampleFlights(origin, destination, departureDate, "out");
    const wantsReturn = Boolean(returnDate) && tripType !== "oneway";
    const returnFlights = wantsReturn
      ? buildSampleFlights(destination, origin, returnDate, "ret")
      : [];

    return c.json({
      query: {
        origin,
        destination,
        departureDate,
        returnDate: wantsReturn ? returnDate : undefined,
        passengers,
        tripType: tripType === "oneway" ? "oneway" : "roundtrip",
        dateMode: dateMode === "flexible" ? "flexible" : "exact",
      },
      resultsCount: flights.length + returnFlights.length,
      flights,
      returnFlights,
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
