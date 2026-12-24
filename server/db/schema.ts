import {
  pgTable,
  text,
  timestamp,
  boolean,
  integer,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

// -------------------------------------------------------------
// Better-Auth Core Tables
// -------------------------------------------------------------
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  bio: text("bio"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at"),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// -------------------------------------------------------------
// Travel App Tables
// -------------------------------------------------------------
export const trip = pgTable("trip", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  destination: text("destination").notNull(),
  startDate: text("start_date"),
  endDate: text("end_date"),
  tripType: text("trip_type"), // 'roundtrip' | 'oneway'
  dateMode: text("date_mode"), // 'exact' | 'flexible'
  flexibilityDays: integer("flexibility_days"),
  budget: integer("budget"),
  status: text("status").notNull().default("planning"), // 'planning' | 'booked' | 'completed' | 'cancelled'
  notes: text("notes"),
  destinationLat: text("destination_lat"),
  destinationLng: text("destination_lng"),
  trackingActive: boolean("tracking_active").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const chatSession = pgTable("chat_session", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  title: text("title").notNull().default("New Travel Planning Session"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const chatMessage = pgTable("chat_message", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  sessionId: text("session_id")
    .notNull()
    .references(() => chatSession.id, { onDelete: "cascade" }),
  role: text("role").notNull(), // 'user' | 'assistant' | 'system'
  content: text("content").notNull(),
  metadata: text("metadata"), // JSON string for structured flight/hotel data
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const flightSearch = pgTable("flight_search", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
  origin: text("origin").notNull(),
  destination: text("destination").notNull(),
  departureDate: text("departure_date").notNull(),
  returnDate: text("return_date"),
  passengers: integer("passengers").default(1),
  results: text("results"), // JSON stringified cached flight options
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// -------------------------------------------------------------
// Events, Activities & Places Catalog
// -------------------------------------------------------------
export const travelActivity = pgTable("travel_activity", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  category: text("category").notNull().default("activity"), // 'event' | 'activity' | 'food' | 'landmark' | 'nightlife' | 'day-trip' | 'stay'
  destination: text("destination").notNull(),
  neighborhood: text("neighborhood"),
  summary: text("summary").notNull(),
  description: text("description").notNull(),
  highlights: text("highlights"), // JSON string[] of key highlights
  bestTime: text("best_time"),
  duration: text("duration"),
  priceRange: text("price_range"),
  address: text("address"),
  imageUrl: text("image_url"),
  googlePlaceId: text("google_place_id"),
  latitude: text("latitude"),
  longitude: text("longitude"),
  websiteUrl: text("website_url"),
  bookingUrl: text("booking_url"),
  rating: text("rating"),
  tags: text("tags"), // JSON string[] of tags
  source: text("source").notNull().default("curated"), // 'curated' | 'ai-concierge' | 'parallel-search' | 'google-places'
  webSnippets: text("web_snippets"), // JSON array of { title, url, description } from Parallel/Brave Web Search
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const tripActivity = pgTable("trip_activity", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  tripId: text("trip_id")
    .notNull()
    .references(() => trip.id, { onDelete: "cascade" }),
  activityId: text("activity_id")
    .notNull()
    .references(() => travelActivity.id, { onDelete: "cascade" }),
  dayNumber: integer("day_number"),
  notes: text("notes"),
  visited: boolean("visited").notNull().default(false),
  visitedAt: timestamp("visited_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const tripTrackPoint = pgTable("trip_track_point", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  tripId: text("trip_id")
    .notNull()
    .references(() => trip.id, { onDelete: "cascade" }),
  latitude: text("latitude").notNull(),
  longitude: text("longitude").notNull(),
  accuracy: text("accuracy"),
  recordedAt: timestamp("recorded_at").notNull().defaultNow(),
});

// -------------------------------------------------------------
// Relations
// -------------------------------------------------------------
export const userRelations = relations(user, ({ many }) => ({
  sessions: many(session),
  accounts: many(account),
  trips: many(trip),
  chatSessions: many(chatSession),
}));

export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, {
    fields: [session.userId],
    references: [user.id],
  }),
}));

export const tripRelations = relations(trip, ({ one, many }) => ({
  user: one(user, {
    fields: [trip.userId],
    references: [user.id],
  }),
  tripActivities: many(tripActivity),
  trackPoints: many(tripTrackPoint),
}));

export const travelActivityRelations = relations(travelActivity, ({ many }) => ({
  tripActivities: many(tripActivity),
}));

export const tripActivityRelations = relations(tripActivity, ({ one }) => ({
  trip: one(trip, {
    fields: [tripActivity.tripId],
    references: [trip.id],
  }),
  activity: one(travelActivity, {
    fields: [tripActivity.activityId],
    references: [travelActivity.id],
  }),
}));

export const tripTrackPointRelations = relations(tripTrackPoint, ({ one }) => ({
  trip: one(trip, {
    fields: [tripTrackPoint.tripId],
    references: [trip.id],
  }),
}));

export const chatSessionRelations = relations(chatSession, ({ one, many }) => ({
  user: one(user, {
    fields: [chatSession.userId],
    references: [user.id],
  }),
  messages: many(chatMessage),
}));

export const chatMessageRelations = relations(chatMessage, ({ one }) => ({
  session: one(chatSession, {
    fields: [chatMessage.sessionId],
    references: [chatSession.id],
  }),
}));
