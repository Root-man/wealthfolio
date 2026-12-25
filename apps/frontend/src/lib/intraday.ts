import type { TimePeriod } from "@/lib/types";
import { format, parseISO, subDays, subWeeks } from "date-fns";

/** A price or account value recorded within the day. */
export interface IntradayPoint {
  recordedAt: string;
  /** Day of the daily row this point belongs to (YYYY-MM-DD). */
  day: string;
  value: number;
  currency: string;
}

const dayKey = (date: Date) => format(date, "yyyy-MM-dd");

/**
 * The day whose close an asset's 1D or 1W line starts from; undefined for longer views,
 * which stay daily. 1D covers the latest day with a price, so a weekend shows Friday, unless
 * that is over five days ago: more than markets close for.
 */
export function intradayBaseDay(
  period: TimePeriod,
  latestDay: string | undefined,
  now: Date,
): string | undefined {
  if (period === "1W") return dayKey(subWeeks(now, 1));
  if (period !== "1D") return undefined;
  const isRecent = latestDay !== undefined && latestDay >= dayKey(subDays(now, 5));
  return dayKey(subDays(isRecent ? parseISO(latestDay) : now, 1));
}

/**
 * The last daily row up to `baseDay`, then for each later day its recorded points, or its
 * daily row when it has none. `daily` runs oldest first.
 */
export function withIntradayPoints<T>(
  daily: T[],
  dayOf: (row: T) => string,
  baseDay: string,
  points: IntradayPoint[],
  toRow: (point: IntradayPoint, row: T) => T,
): T[] {
  const pointsByDay = new Map<string, IntradayPoint[]>();
  for (const point of points) {
    const sameDay = pointsByDay.get(point.day);
    if (sameDay) sameDay.push(point);
    else pointsByDay.set(point.day, [point]);
  }
  return [
    ...daily.filter((row) => dayOf(row) <= baseDay).slice(-1),
    ...daily
      .filter((row) => dayOf(row) > baseDay)
      .flatMap((row) => pointsByDay.get(dayOf(row))?.map((point) => toRow(point, row)) ?? [row]),
  ];
}
