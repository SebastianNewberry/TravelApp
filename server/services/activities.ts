import { desc, eq, ilike, or } from "drizzle-orm";
import { db, travelActivity } from "../db";
import { searchWebLive, type WebSearchResult } from "./parallel-search";
import { lookupPlaceDetailsAndPhoto } from "./places";

export type ActivityCategory =
  | "event"
  | "activity"
  | "food"
  | "landmark"
  | "nightlife"
  | "day-trip"
  | "stay";

export interface ActivityRecord {
  id: string;
  slug: string;
  title: string;
  category: ActivityCategory;
  destination: string;
  neighborhood?: string | null;
  summary: string;
  description: string;
  highlights: string[];
  bestTime?: string | null;
  duration?: string | null;
  priceRange?: string | null;
  address?: string | null;
  imageUrl?: string | null;
  googlePlaceId?: string | null;
  latitude?: string | null;
  longitude?: string | null;
  websiteUrl?: string | null;
  bookingUrl?: string | null;
  rating?: string | null;
  tags: string[];
  source: string;
  webSnippets: WebSearchResult[];
  createdAt: string;
  updatedAt: string;
}

export interface UpsertActivityInput {
  title: string;
  category?: ActivityCategory;
  destination: string;
  neighborhood?: string;
  summary: string;
  description: string;
  highlights?: string[];
  bestTime?: string;
  duration?: string;
  priceRange?: string;
  address?: string;
  imageUrl?: string;
  googlePlaceId?: string;
  latitude?: string;
  longitude?: string;
  websiteUrl?: string;
  bookingUrl?: string;
  rating?: string;
  tags?: string[];
  source?: "curated" | "ai-concierge" | "parallel-search" | "google-places";
  webSnippets?: WebSearchResult[];
}

function makeSlug(destination: string, title: string): string {
  const base = `${destination.split(",")[0]}-${title}`
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return base || `activity-${Date.now()}`;
}

function safeParseJsonArray<T>(raw: string | null | undefined): T[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function serializeActivityRow(
  row: typeof travelActivity.$inferSelect,
): ActivityRecord {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    category: (row.category as ActivityCategory) || "activity",
    destination: row.destination,
    neighborhood: row.neighborhood,
    summary: row.summary,
    description: row.description,
    highlights: safeParseJsonArray<string>(row.highlights),
    bestTime: row.bestTime,
    duration: row.duration,
    priceRange: row.priceRange,
    address: row.address,
    imageUrl: row.imageUrl,
    googlePlaceId: row.googlePlaceId,
    latitude: row.latitude,
    longitude: row.longitude,
    websiteUrl: row.websiteUrl,
    bookingUrl: row.bookingUrl,
    rating: row.rating,
    tags: safeParseJsonArray<string>(row.tags),
    source: row.source,
    webSnippets: safeParseJsonArray<WebSearchResult>(row.webSnippets),
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
  };
}

export async function upsertActivity(
  input: UpsertActivityInput,
): Promise<ActivityRecord> {
  const slug = makeSlug(input.destination, input.title);
  const existing = await db
    .select()
    .from(travelActivity)
    .where(eq(travelActivity.slug, slug))
    .limit(1);

  const needsPhotoOrPlace =
    !input.imageUrl && (existing.length === 0 || !existing[0].imageUrl);

  const placeMeta = needsPhotoOrPlace
    ? await lookupPlaceDetailsAndPhoto({
        title: input.title,
        destination: input.destination,
        neighborhood: input.neighborhood,
      }).catch(() => ({} as Awaited<ReturnType<typeof lookupPlaceDetailsAndPhoto>>))
    : {};

  if (existing.length > 0) {
    const prev = existing[0];
    const [updated] = await db
      .update(travelActivity)
      .set({
        title: input.title || prev.title,
        category: input.category || prev.category,
        destination: input.destination || prev.destination,
        neighborhood: input.neighborhood ?? prev.neighborhood,
        summary: input.summary || prev.summary,
        description:
          input.description && input.description.length > prev.description.length
            ? input.description
            : prev.description,
        highlights:
          input.highlights && input.highlights.length > 0
            ? JSON.stringify(input.highlights)
            : prev.highlights,
        bestTime: input.bestTime ?? prev.bestTime,
        duration: input.duration ?? prev.duration,
        priceRange: input.priceRange ?? prev.priceRange,
        address: placeMeta.formattedAddress ?? input.address ?? prev.address,
        imageUrl: input.imageUrl ?? placeMeta.imageUrl ?? prev.imageUrl,
        googlePlaceId:
          input.googlePlaceId ?? placeMeta.googlePlaceId ?? prev.googlePlaceId,
        latitude: input.latitude ?? placeMeta.latitude ?? prev.latitude,
        longitude: input.longitude ?? placeMeta.longitude ?? prev.longitude,
        websiteUrl: placeMeta.websiteUri ?? input.websiteUrl ?? prev.websiteUrl,
        bookingUrl: input.bookingUrl ?? prev.bookingUrl,
        rating: placeMeta.rating ?? input.rating ?? prev.rating,
        tags:
          input.tags && input.tags.length > 0
            ? JSON.stringify(input.tags)
            : prev.tags,
        webSnippets:
          input.webSnippets && input.webSnippets.length > 0
            ? JSON.stringify(input.webSnippets)
            : prev.webSnippets,
        updatedAt: new Date(),
      })
      .where(eq(travelActivity.id, prev.id))
      .returning();

    return serializeActivityRow(updated);
  }

  const [created] = await db
    .insert(travelActivity)
    .values({
      slug,
      title: input.title,
      category: input.category || "activity",
      destination: input.destination,
      neighborhood: input.neighborhood,
      summary: input.summary,
      description: input.description,
      highlights: JSON.stringify(input.highlights ?? []),
      bestTime: input.bestTime,
      duration: input.duration,
      priceRange: input.priceRange,
      address: placeMeta.formattedAddress ?? input.address,
      imageUrl: input.imageUrl ?? placeMeta.imageUrl,
      googlePlaceId: input.googlePlaceId ?? placeMeta.googlePlaceId,
      latitude: input.latitude ?? placeMeta.latitude,
      longitude: input.longitude ?? placeMeta.longitude,
      websiteUrl: placeMeta.websiteUri ?? input.websiteUrl,
      bookingUrl: input.bookingUrl,
      rating: placeMeta.rating ?? input.rating,
      tags: JSON.stringify(input.tags ?? []),
      source: input.source || "ai-concierge",
      webSnippets: JSON.stringify(input.webSnippets ?? []),
    })
    .returning();

  return serializeActivityRow(created);
}

const STARTER_ACTIVITIES: UpsertActivityInput[] = [
  {
    title: "Musée d'Orsay",
    category: "event",
    destination: "Paris, France",
    neighborhood: "7th Arrondissement · Left Bank",
    summary: "Wander Impressionist masterpieces inside a Beaux-Arts railway station after daytime crowds clear.",
    description:
      "Housed in the grand 1900 Gare d'Orsay overlooking the Seine, the Musée d'Orsay holds the world's finest collection of Monet, Van Gogh, Degas, and Renoir. Thursday late openings transform the nave into a calm, glowing evening gallery experience with panoramic views through the iconic rooftop clock.",
    highlights: [
      "World-class Monet, Van Gogh & Renoir galleries on Level 5",
      "Sunset view of Montmartre through the giant station clock",
      "Thursday evening hours stay open until 9:45 PM with fewer crowds",
    ],
    bestTime: "Thursday evenings (6:00 PM – 9:30 PM)",
    duration: "2–3 hours",
    priceRange: "$18 · €16",
    address: "Esplanade Valéry Giscard d'Estaing, 75007 Paris",
    websiteUrl: "https://www.musee-orsay.fr/en",
    rating: "4.8",
    tags: ["Art", "Evening Event", "Iconic"],
    source: "curated",
  },
  {
    title: "Seine Twilight Jazz & Aperitif Cruise",
    category: "activity",
    destination: "Paris, France",
    neighborhood: "Pont Neuf · Île de la Cité",
    summary: "Glide past Notre-Dame, the Louvre, and the sparkling Eiffel Tower at golden hour.",
    description:
      "Board an intimate glass-and-teak riverboat departing from Pont Neuf just before sunset. Watch Paris's limestone bridges light up while enjoying French wine, artisanal cheese, and live acoustic jazz as the Eiffel Tower shimmers on the hour.",
    highlights: [
      "Front-row views of Eiffel Tower sparkle on the hour",
      "Small-boat route passing under Pont Alexandre III & Notre-Dame",
      "Includes curated tasting glass & local charcuterie",
    ],
    bestTime: "30 minutes before sunset",
    duration: "1.5 hours",
    priceRange: "$35 – $65",
    address: "Square du Vert-Galant, Pont Neuf, 75001 Paris",
    rating: "4.7",
    tags: ["River Cruise", "Sunset", "Romantic"],
    source: "curated",
  },
  {
    title: "teamLab Borderless Digital Art Museum",
    category: "event",
    destination: "Tokyo, Japan",
    neighborhood: "Azabudai Hills · Minato",
    summary: "Step inside a borderless world of floor-to-ceiling reactive projections and light rooms.",
    description:
      "Located in Tokyo's sleek Azabudai Hills complex, teamLab Borderless lets artworks flow seamlessly between rooms, react to your movement, and evolve in real time. Do not miss the En Tea House inside where digital flowers bloom inside your matcha bowl.",
    highlights: [
      "Book timed entry tickets 2–3 weeks ahead (sells out fast)",
      "Includes the glowing Crystal World & Infinite Forest installations",
      "Stop at En Tea House inside for interactive blooming matcha",
    ],
    bestTime: "Weekday first entry (9:00 AM)",
    duration: "2–3 hours",
    priceRange: "$28 – $34",
    address: "Azabudai Hills Garden Plaza B B1, Minato-ku, Tokyo",
    websiteUrl: "https://www.teamlab.art/e/tokyo/",
    rating: "4.8",
    tags: ["Immersive", "Art", "Must-Book"],
    source: "curated",
  },
  {
    title: "Tsukiji Outer Market",
    category: "food",
    destination: "Tokyo, Japan",
    neighborhood: "Chuo City · Tsukiji",
    summary: "Graze on sizzling wagyu skewers, fresh uni bowls, tamagoyaki, and matcha from 400+ stalls.",
    description:
      "While wholesale tuna auctions moved to Toyosu, Tsukiji's historic outer market lanes remain Tokyo's liveliest morning culinary playground. Arrive hungry to sample grilled scallops, Japanese rolled omelette straight off the pan, and ultra-fresh nigiri.",
    highlights: [
      "Try sweet rolled tamagoyaki at Yamacho or Marutake",
      "Counter-seat sushi & uni donburi before noon rush",
      "Pick up artisan Japanese chef knives & ceremonial matcha",
    ],
    bestTime: "8:00 AM – 10:30 AM",
    duration: "2 hours",
    priceRange: "$20 – $45",
    address: "4-16-2 Tsukiji, Chuo-ku, Tokyo",
    rating: "4.7",
    tags: ["Street Food", "Sushi", "Morning"],
    source: "curated",
  },
  {
    title: "Alfama Fado & Candlelit Tapas Night",
    category: "nightlife",
    destination: "Lisbon, Portugal",
    neighborhood: "Alfama Historic Quarter",
    summary: "Experience soulful live Portuguese Fado music tucked inside cobblestone tavernas.",
    description:
      "As dusk settles over Alfama's tiled alleys, intimate neighborhood casas dim the lights and silence falls for Fado—Lisbon's haunting, UNESCO-recognized musical tradition accompanied by 12-string Portuguese guitar, petiscos, and Douro red wine.",
    highlights: [
      "Authentic acoustic sets in historic stone-vaulted rooms",
      "Pair with grilled chouriço, bacalhau, and vinho verde",
      "Stroll Miradouro de Santa Luzia beforehand for river views",
    ],
    bestTime: "8:30 PM – 11:30 PM",
    duration: "2.5 hours",
    priceRange: "$35 – $60",
    address: "Rua de São Miguel, Alfama, 1100 Lisbon",
    rating: "4.8",
    tags: ["Live Music", "Culture", "Dining"],
    source: "curated",
  },
  {
    title: "Pena Palace, Sintra",
    category: "day-trip",
    destination: "Lisbon, Portugal",
    neighborhood: "Sintra Mountains · 40 min by train",
    summary: "Explore technicolor hilltop palaces, misty cedar forests, and cliffside medieval ramparts.",
    description:
      "Hop a direct commuter train from Rossio Station to Sintra, a UNESCO fairytale town perched above the Atlantic. Start early at vibrant Pena Palace, hike the pine trails to the 9th-century Castle of the Moors, and finish at Quinta da Regaleira's Initiation Well.",
    highlights: [
      "Direct 40-minute train from Lisbon's Rossio Station",
      "Reserve the 9:30 AM Pena Palace interior slot to beat buses",
      "Descend the spiral Initiation Well at Quinta da Regaleira",
    ],
    bestTime: "Depart Lisbon by 8:00 AM",
    duration: "Full day (6–8 hours)",
    priceRange: "$30 – $55",
    address: "Estrada da Pena, 2710-609 Sintra",
    rating: "4.9",
    tags: ["UNESCO", "Castles", "Day Trip"],
    source: "curated",
  },
  {
    title: "Colosseum Underground & Roman Forum",
    category: "landmark",
    destination: "Rome, Italy",
    neighborhood: "Monti · Ancient Rome",
    summary: "Walk the gladiator arena floor and subterranean tunnels before exploring the Imperial Forum.",
    description:
      "Go beyond standard entry with access to the Colosseum's arena floor and hypogeum tunnels where gladiators and stage lifts prepared for spectacles. Continue directly into the Roman Forum and Palatine Hill for sweeping views over ancient Rome.",
    highlights: [
      "Step onto the reconstructed gladiator arena floor",
      "Combined ticket covers Palatine Hill & Roman Forum",
      "Book official Parco Colosseo tickets 30 days ahead",
    ],
    bestTime: "8:30 AM opening or late afternoon light",
    duration: "3 hours",
    priceRange: "$26 – $65",
    address: "Piazza del Colosseo, 1, 00184 Roma",
    websiteUrl: "https://ticketing.colosseo.it/en/",
    rating: "4.9",
    tags: ["History", "UNESCO", "Architecture"],
    source: "curated",
  },
  {
    title: "Trastevere Pasta & Gelato Crawl",
    category: "food",
    destination: "Rome, Italy",
    neighborhood: "Trastevere · West Bank",
    summary: "Feast on Roman cacio e pepe, crispy supplì, and artisanal pistachio gelato under ivy-draped alleys.",
    description:
      "Cross Ponte Sisto at aperitivo hour into Trastevere's ochre-walled piazzas. Start with fried rice supplì and a Spritz, settle into a family-run trattoria for carbonara or amatriciana, and finish with small-batch gelato along Piazza Santa Maria.",
    highlights: [
      "Golden-hour stroll across Ponte Sisto with street musicians",
      "Classic Roman pastas: cacio e pepe, gricia & carbonara",
      "Vibrant piazza atmosphere well past midnight",
    ],
    bestTime: "6:30 PM – 10:30 PM",
    duration: "3 hours",
    priceRange: "$30 – $55",
    address: "Piazza di Santa Maria in Trastevere, 00153 Roma",
    rating: "4.8",
    tags: ["Foodie", "Pasta", "Neighborhood"],
    source: "curated",
  },
  {
    title: "Sky Lagoon",
    category: "activity",
    destination: "Reykjavik, Iceland",
    neighborhood: "Kársnes Harbor · 15 min from downtown",
    summary: "Soak in a dramatic turf-walled infinity lagoon overlooking the North Atlantic.",
    description:
      "Carved into volcanic seaside cliffs just outside downtown Reykjavik, Sky Lagoon blends warm geothermal waters with a 7-step Icelandic Skjól ritual—cold plunge, glass-walled ocean sauna, glacial mist, and sea-salt body scrub.",
    highlights: [
      "230-foot geothermal infinity edge facing the North Atlantic",
      "Ocean-view cedar sauna with floor-to-ceiling panoramic glass",
      "Ideal first-day jet-lag reset or sunset Northern Lights soak",
    ],
    bestTime: "Sunset or crisp winter evenings",
    duration: "2–3 hours",
    priceRange: "$75 – $110",
    address: "Vesturvör 44-48, 200 Kópavogur, Iceland",
    websiteUrl: "https://www.skylagoon.com/",
    rating: "4.9",
    tags: ["Geothermal", "Wellness", "Ocean Views"],
    source: "curated",
  },
];

let seedAttempted = false;
let backfillRunning = false;

export async function ensureStarterActivitiesSeeded(): Promise<void> {
  if (seedAttempted) return;
  seedAttempted = true;
  try {
    const existing = await db.select({ id: travelActivity.id }).from(travelActivity).limit(1);
    if (existing.length > 0) return;

    for (const item of STARTER_ACTIVITIES) {
      await upsertActivity(item);
    }
  } catch (err: any) {
    seedAttempted = false;
    console.warn("Starter activities seed skipped:", err?.message);
  }
}

async function backfillMissingPhotos(
  rows: (typeof travelActivity.$inferSelect)[],
): Promise<void> {
  if (backfillRunning) return;
  const missing = rows.filter((r) => !r.imageUrl).slice(0, 12);
  if (missing.length === 0) return;

  backfillRunning = true;
  try {
    for (const row of missing) {
      const meta = await lookupPlaceDetailsAndPhoto({
        title: row.title,
        destination: row.destination,
        neighborhood: row.neighborhood,
      }).catch(() => ({} as Awaited<ReturnType<typeof lookupPlaceDetailsAndPhoto>>));

      if (!meta.imageUrl && !meta.googlePlaceId) continue;
      await db
        .update(travelActivity)
        .set({
          imageUrl: meta.imageUrl ?? row.imageUrl,
          googlePlaceId: meta.googlePlaceId ?? row.googlePlaceId,
          address: meta.formattedAddress ?? row.address,
          rating: meta.rating ?? row.rating,
          websiteUrl: meta.websiteUri ?? row.websiteUrl,
          latitude: meta.latitude ?? row.latitude,
          longitude: meta.longitude ?? row.longitude,
          updatedAt: new Date(),
        })
        .where(eq(travelActivity.id, row.id));
    }
  } finally {
    backfillRunning = false;
  }
}

export async function listActivities(filters?: {
  destination?: string;
  category?: string;
  search?: string;
  limit?: number;
}): Promise<ActivityRecord[]> {
  await ensureStarterActivitiesSeeded();

  let rows = await db
    .select()
    .from(travelActivity)
    .orderBy(desc(travelActivity.updatedAt))
    .limit(filters?.limit ?? 40);

  if (rows.some((r) => !r.imageUrl)) {
    await backfillMissingPhotos(rows);
    rows = await db
      .select()
      .from(travelActivity)
      .orderBy(desc(travelActivity.updatedAt))
      .limit(filters?.limit ?? 40);
  }

  let serialized = rows.map(serializeActivityRow);

  if (filters?.destination && filters.destination.toLowerCase() !== "all") {
    const destLower = filters.destination.toLowerCase();
    serialized = serialized.filter((a) =>
      a.destination.toLowerCase().includes(destLower),
    );
  }

  if (filters?.category && filters.category.toLowerCase() !== "all") {
    const catLower = filters.category.toLowerCase();
    serialized = serialized.filter((a) => a.category.toLowerCase() === catLower);
  }

  if (filters?.search?.trim()) {
    const q = filters.search.trim().toLowerCase();
    serialized = serialized.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.destination.toLowerCase().includes(q) ||
        a.summary.toLowerCase().includes(q) ||
        a.tags.some((t) => t.toLowerCase().includes(q)),
    );
  }

  return serialized;
}

export async function getActivityById(id: string): Promise<ActivityRecord | null> {
  const rows = await db
    .select()
    .from(travelActivity)
    .where(or(eq(travelActivity.id, id), eq(travelActivity.slug, id)))
    .limit(1);

  if (rows.length === 0) return null;
  return serializeActivityRow(rows[0]);
}

export async function enrichActivityWithLiveSearch(id: string): Promise<{
  activity: ActivityRecord;
  searchConfigured: boolean;
  searchProvider: "parallel" | "brave" | "none";
  resultsCount: number;
  photoRefreshed: boolean;
  message?: string;
}> {
  const existing = await getActivityById(id);
  if (!existing) {
    throw new Error("Activity not found");
  }

  const query = `${existing.title} ${existing.destination} official tickets hours reviews`;
  const [search, placeMeta] = await Promise.all([
    searchWebLive({
      query,
      focus: `Official site, opening hours, ticket prices, and local tips for ${existing.title}`,
      count: 6,
    }),
    lookupPlaceDetailsAndPhoto({
      title: existing.title,
      destination: existing.destination,
      neighborhood: existing.neighborhood,
    }).catch(() => ({} as Awaited<ReturnType<typeof lookupPlaceDetailsAndPhoto>>)),
  ]);

  const bestUrl =
    placeMeta.websiteUri || existing.websiteUrl || search.results[0]?.url || undefined;
  const bestImage = placeMeta.imageUrl || existing.imageUrl || undefined;
  const photoRefreshed = Boolean(placeMeta.imageUrl && placeMeta.imageUrl !== existing.imageUrl);

  const [updated] = await db
    .update(travelActivity)
    .set({
      websiteUrl: bestUrl,
      imageUrl: bestImage,
      googlePlaceId: placeMeta.googlePlaceId ?? existing.googlePlaceId,
      address: placeMeta.formattedAddress ?? existing.address,
      rating: placeMeta.rating ?? existing.rating,
      latitude: placeMeta.latitude ?? existing.latitude,
      longitude: placeMeta.longitude ?? existing.longitude,
      webSnippets:
        search.results.length > 0
          ? JSON.stringify(search.results)
          : JSON.stringify(existing.webSnippets),
      source:
        existing.source === "curated"
          ? "curated"
          : search.provider === "parallel"
            ? "parallel-search"
            : existing.source,
      updatedAt: new Date(),
    })
    .where(eq(travelActivity.id, existing.id))
    .returning();

  return {
    activity: serializeActivityRow(updated),
    searchConfigured: search.configured,
    searchProvider: search.provider,
    resultsCount: search.results.length,
    photoRefreshed,
    message: search.message,
  };
}

export async function findActivitiesForDestination(
  destination: string,
  limit = 4,
): Promise<ActivityRecord[]> {
  await ensureStarterActivitiesSeeded();
  const city = destination.split(",")[0].trim();
  if (!city) return [];
  const rows = await db
    .select()
    .from(travelActivity)
    .where(ilike(travelActivity.destination, `%${city}%`))
    .orderBy(desc(travelActivity.updatedAt))
    .limit(limit);
  return rows.map(serializeActivityRow);
}
