import { useBalancePrivacy } from "@/hooks/use-balance-privacy";
import { useIsMobileViewport } from "@/hooks/use-platform";
import { useAmountFormatting, useDateFormatting } from "@wealthfolio/ui";
import { formatPerformanceAxisDate, performanceAxis } from "./performance-chart-axis";

type DateFormatting = ReturnType<typeof useDateFormatting>;

/** Round values inside the domain, about `count` of them (420,000 and 440,000, not 431,274). */
export function roundTicks([min, max]: [number, number], count: number): number[] {
  const span = max - min;
  if (!(span > 0) || !Number.isFinite(span)) return [];
  const power = 10 ** Math.floor(Math.log10(span / count));
  const step = [1, 2, 5, 10].map((factor) => factor * power).find((size) => size >= span / count)!;
  const ticks: number[] = [];
  // Whole multiples of the step: no float drift, and `+ 0` turns -0 into 0.
  for (let index = Math.ceil(min / step); index * step <= max; index += 1) {
    ticks.push(index * step + 0);
  }
  return ticks;
}

/**
 * Date ticks and their labels. Rows are days (YYYY-MM-DD) or times within one (ISO 8601): a
 * single day of times is labelled by the hour, several days once each, where the day starts.
 * `edgeGap` is performanceAxis's: the share at each end where a centred label would be cut off.
 */
export function historyDateAxis(
  dates: string[],
  maxTicks: number,
  formatting: DateFormatting,
  edgeGap = 0.04,
) {
  const times = dates.filter((date) => date.includes("T"));
  if (times.length === 0) {
    const axis = performanceAxis(dates, maxTicks, edgeGap);
    return {
      ticks: axis.ticks,
      label: (date: string) => formatPerformanceAxisDate(date, axis, formatting),
    };
  }
  const day = (date: string) =>
    date.includes("T")
      ? formatting.formatDate(date, { month: "short", day: "numeric" })
      : formatting.formatCalendarDate(date, { month: "short", day: "numeric" });
  const dayStarts = dates.filter(
    (date, index) => index === 0 || day(date) !== day(dates[index - 1]),
  );
  // The first row is the close the line starts from.
  if (dayStarts.length > 2) return { ticks: dayStarts.slice(1), label: day };
  const step = Math.max(1, Math.ceil(times.length / maxTicks));
  return {
    ticks: times.filter((_, index) => index % step === Math.floor(step / 2)),
    label: (date: string) => formatting.formatTime(date, { hour: "numeric", minute: "2-digit" }),
  };
}

const tick = { fontSize: "0.6875rem", fill: "var(--muted-foreground)" };
const plain = { tick, tickLine: false, axisLine: false, interval: 0 } as const;

/** Recharts props for the date axis, value axis and rules of a value-over-time chart. */
export function useHistoryChartAxes({
  dates,
  domain,
  isLog = false,
  currency,
}: {
  dates: string[];
  domain: [number, number];
  isLog?: boolean;
  currency: string;
}) {
  const dateFormatting = useDateFormatting();
  const { formatAmount, formatCompactAmount } = useAmountFormatting();
  const { isBalanceHidden } = useBalancePrivacy();
  const isMobile = useIsMobileViewport();

  const dateAxis = historyDateAxis(dates, isMobile ? 4 : 7, dateFormatting, isMobile ? 0.08 : 0.04);
  const valueTicks = roundTicks(domain, 5);
  const compact = (value: number) => formatCompactAmount(value, currency, false);
  // A narrow range on a large balance: every tick would read "474K".
  const isDistinct = new Set(valueTicks.map(compact)).size === valueTicks.length;
  const formatValue = (value: number) =>
    isBalanceHidden ? "••" : isDistinct ? compact(value) : formatAmount(value, currency, false);

  return {
    grid: {
      vertical: false,
      syncWithTicks: true,
      // Recharts measures a label per point for vertical rules, even when they are off.
      verticalCoordinatesGenerator: () => [],
      stroke: "var(--border)",
    },
    x: {
      ...plain,
      axisLine: { stroke: "var(--border)" },
      ticks: dateAxis.ticks,
      tickFormatter: dateAxis.label,
      tickMargin: 8,
    },
    // On the right, where the line ends. A log scale spaces its own ticks.
    y: {
      ...plain,
      ...(isLog && { interval: "preserveStartEnd" as const }),
      ticks: isLog ? undefined : valueTicks,
      tickFormatter: formatValue,
      orientation: "right" as const,
      width: "auto" as const,
    },
  };
}
