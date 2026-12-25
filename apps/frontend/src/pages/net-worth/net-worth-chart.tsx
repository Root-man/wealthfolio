import { useHapticFeedback } from "@/hooks";
import { useBalancePrivacy } from "@/hooks/use-balance-privacy";
import { useHistoryChartAxes } from "@/components/history-chart-axes";
import { useIsMobileViewport, useViewportBelow } from "@/hooks/use-platform";
import type { NetWorthHistoryPoint } from "@/lib/types";
import { formatDate } from "@/lib/utils";
import { AmountDisplay, useDateFormatting } from "@wealthfolio/ui";
import { ChartConfig, ChartContainer } from "@wealthfolio/ui/components/ui/chart";
import type { TFunction } from "i18next";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { Area, AreaChart, CartesianGrid, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import type { MouseHandlerDataParam } from "recharts/types/synchronisation/types";
import { THEME_COLOR } from "./components/utils";

const CHART_SCRUB_HAPTIC_INTERVAL_MS = 80;

interface ChartDataPoint {
  date: string;
  netWorth: number | null;
  totalAssets: number;
  totalLiabilities: number;
  currency: string;
}

interface TooltipEntry {
  dataKey?: string | number;
  payload?: ChartDataPoint;
}

interface TooltipBaseProps {
  active?: boolean;
  payload?: TooltipEntry[];
}

interface CustomTooltipProps extends TooltipBaseProps {
  isBalanceHidden: boolean;
  t: TFunction;
}

const CustomTooltip = ({ active, payload, isBalanceHidden, t }: CustomTooltipProps) => {
  const dateFormatting = useDateFormatting();

  if (!active || !payload?.length) {
    return null;
  }

  const entry = payload[0]?.payload;
  if (!entry) {
    return null;
  }

  if (entry.netWorth === null) return null;
  const hasLiabilities = entry.totalLiabilities > 0;

  return (
    <div className="bg-popover grid grid-cols-1 gap-1.5 rounded-md border p-2 shadow-md">
      <p className="text-muted-foreground text-xs">{formatDate(entry.date, dateFormatting)}</p>

      {/* Net Worth - primary value */}
      <div className="flex items-center justify-between space-x-4">
        <div className="flex items-center space-x-1.5">
          <span className="block h-0.5 w-3" style={{ backgroundColor: THEME_COLOR }} />
          <span className="text-muted-foreground text-xs">
            {t("insights:networth.chart.net_worth_label")}
          </span>
        </div>
        <AmountDisplay
          value={entry.netWorth}
          currency={entry.currency}
          isHidden={isBalanceHidden}
          className="text-xs font-semibold"
        />
      </div>

      {/* Show breakdown only if there are liabilities (otherwise net worth = assets) */}
      {hasLiabilities && (
        <div className="border-border mt-1 border-t pt-1.5">
          <div className="flex items-center justify-between space-x-4">
            <span className="text-muted-foreground/70 text-xs">
              {t("insights:networth.chart.assets_label")}
            </span>
            <AmountDisplay
              value={entry.totalAssets}
              currency={entry.currency}
              isHidden={isBalanceHidden}
              className="text-muted-foreground text-xs"
            />
          </div>
          <div className="flex items-center justify-between space-x-4">
            <span className="text-muted-foreground/70 text-xs">
              {t("insights:networth.chart.liabilities_label")}
            </span>
            <span className="text-muted-foreground text-xs">
              -
              <AmountDisplay
                value={entry.totalLiabilities}
                currency={entry.currency}
                isHidden={isBalanceHidden}
                className="inline text-xs"
              />
            </span>
          </div>
        </div>
      )}
    </div>
  );
};

/**
 * Transform NetWorthHistoryPoint data to chart-compatible format
 */
function transformData(data: NetWorthHistoryPoint[]): ChartDataPoint[] {
  return data.map((point) => ({
    date: point.date,
    netWorth: point.valueStatus && point.valueStatus !== "complete" ? null : point.netWorth,
    totalAssets: point.totalAssets,
    totalLiabilities: point.totalLiabilities,
    currency: point.currency,
  }));
}

interface NetWorthChartProps {
  data: NetWorthHistoryPoint[];
  isLoading?: boolean;
}

export function NetWorthChart({ data, isLoading }: NetWorthChartProps) {
  const { t } = useTranslation();
  const { triggerHaptic } = useHapticFeedback();
  const { isBalanceHidden } = useBalancePrivacy();
  const isMobile = useIsMobileViewport();
  // globals.css clips flex overflow through 1024px; useViewportBelow is exclusive.
  const keepTooltipInside = useViewportBelow(1025);
  const isTouchScrubbingRef = useRef(false);
  const lastHapticLabelRef = useRef<string | number | undefined>(undefined);
  const lastHapticAtRef = useRef(0);

  const chartData = transformData(data);

  const chartConfig = {
    netWorth: {
      label: t("insights:networth.chart.net_worth"),
    },
  } satisfies ChartConfig;

  const crossesZero =
    chartData.some((point) => point.netWorth !== null && point.netWorth < 0) &&
    chartData.some((point) => point.netWorth !== null && point.netWorth > 0);

  const known = chartData.flatMap(({ netWorth }) => (netWorth === null ? [] : [netWorth]));
  // Not Math.min(...known): a long history can exceed the engine's argument limit.
  const low = known.reduce((min, value) => Math.min(min, value), known[0] ?? 0);
  const high = known.reduce((max, value) => Math.max(max, value), known[0] ?? 0);
  const padding = low === high ? Math.max(Math.abs(low) * 0.02, 1) : (high - low) * 0.06;
  const domain: [number, number] = [low - padding, high + padding];
  const axes = useHistoryChartAxes({
    dates: chartData.map(({ date }) => date),
    domain,
    currency: chartData[0]?.currency ?? "",
  });

  if (isLoading || chartData.length === 0) {
    return null;
  }

  const maybeTriggerScrubHaptic = (chartState: MouseHandlerDataParam) => {
    if (!isMobile || !isTouchScrubbingRef.current || !chartState.isTooltipActive) {
      return;
    }

    const activeLabel = chartState.activeLabel;
    if (activeLabel == null || activeLabel === lastHapticLabelRef.current) {
      return;
    }

    const now = Date.now();
    if (now - lastHapticAtRef.current < CHART_SCRUB_HAPTIC_INTERVAL_MS) {
      return;
    }

    lastHapticLabelRef.current = activeLabel;
    lastHapticAtRef.current = now;
    triggerHaptic();
  };

  const resetTouchScrubState = () => {
    isTouchScrubbingRef.current = false;
    lastHapticLabelRef.current = undefined;
  };

  return (
    <ChartContainer config={chartConfig} className="h-full w-full">
      <AreaChart
        data={chartData}
        margin={{
          // Room for the upper half of a label on the top rule.
          top: 8,
          right: 0,
          left: 0,
          bottom: 0,
        }}
        onMouseLeave={resetTouchScrubState}
        onTouchStart={(chartState) => {
          isTouchScrubbingRef.current = true;
          maybeTriggerScrubHaptic(chartState);
        }}
        onTouchMove={maybeTriggerScrubHaptic}
        onTouchEnd={resetTouchScrubState}
      >
        <Tooltip
          position={keepTooltipInside ? { y: 60 } : { y: -20 }}
          content={(props) => (
            <CustomTooltip
              {...(props as unknown as TooltipBaseProps)}
              isBalanceHidden={isBalanceHidden}
              t={t}
            />
          )}
        />
        <CartesianGrid {...axes.grid} />
        <XAxis {...axes.x} dataKey="date" type="category" />
        <YAxis {...axes.y} type="number" domain={domain} />

        <Area
          animationDuration={300}
          animationEasing="ease-out"
          connectNulls={false}
          type="linear"
          dataKey="netWorth"
          stroke={THEME_COLOR}
          strokeLinejoin="round"
          strokeWidth={1.75}
          fill="none"
        />
        {crossesZero && (
          <ReferenceLine
            y={0}
            stroke="var(--muted-foreground)"
            strokeOpacity={0.4}
            strokeDasharray="4 4"
          />
        )}
      </AreaChart>
    </ChartContainer>
  );
}
