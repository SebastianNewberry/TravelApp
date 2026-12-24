export type TripType = "roundtrip" | "oneway";
export type DateMode = "exact" | "flexible";
export type TripLength = "weekend" | "week" | "twoweeks";

export const TRIP_LENGTHS: { key: TripLength; label: string; days: number }[] = [
  { key: "weekend", label: "Weekend", days: 3 },
  { key: "week", label: "1 week", days: 7 },
  { key: "twoweeks", label: "2 weeks", days: 14 },
];

export function addDaysIso(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T12:00:00`);
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function upcomingMonths(count = 6): { key: string; label: string }[] {
  const now = new Date();
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() + index, 1);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    return {
      key,
      label: date.toLocaleString("en-US", { month: "short", year: "numeric" }),
    };
  });
}

export function tripLengthDays(length: TripLength): number {
  return TRIP_LENGTHS.find((item) => item.key === length)?.days ?? 7;
}

export function flexibleWindow(
  monthKey: string,
  length: TripLength,
): { startDate: string; endDate: string } {
  const [year, month] = monthKey.split("-").map(Number);
  const now = new Date();
  let day = 12;
  if (year === now.getFullYear() && month === now.getMonth() + 1) {
    day = Math.min(26, now.getDate() + 7);
  }
  const startDate = `${monthKey}-${String(day).padStart(2, "0")}`;
  const endDate = addDaysIso(startDate, tripLengthDays(length) - 1);
  return { startDate, endDate };
}

export function formatTripDates(trip: {
  startDate?: string | null;
  endDate?: string | null;
  dateMode?: string | null;
  flexibilityDays?: number | null;
  tripType?: string | null;
}): string | null {
  if (!trip.startDate && !trip.endDate) return null;

  if (trip.dateMode === "flexible") {
    const month = trip.startDate
      ? new Date(`${trip.startDate}T12:00:00`).toLocaleString("en-US", {
          month: "long",
          year: "numeric",
        })
      : "Flexible";
    const range =
      trip.startDate && trip.endDate ? ` · ${trip.startDate} → ${trip.endDate}` : "";
    const flex = trip.flexibilityDays ? ` · ±${trip.flexibilityDays} days` : "";
    const kind = trip.tripType === "oneway" ? " · One way" : "";
    return `Flexible · ${month}${range}${flex}${kind}`;
  }

  if (trip.startDate && trip.endDate) {
    return `${trip.startDate} → ${trip.endDate}`;
  }
  if (trip.tripType === "oneway" && trip.startDate) {
    return `${trip.startDate} · One way`;
  }
  return trip.startDate || trip.endDate || null;
}
