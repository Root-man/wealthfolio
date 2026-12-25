import { useBalancePrivacy } from "@/hooks/use-balance-privacy";
import { cn } from "@/lib/utils";
import { Icons, Skeleton, useAmountFormatting, useNumberFormatting } from "@wealthfolio/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";

export interface AllocationListItem {
  id: string;
  name: string;
  value: number;
  currency: string;
  /** Makes the row a button. */
  onSelect?: () => void;
}

/** Rows kept before the rest fold into one, as in the Breakdown card. */
const TOP_N = 5;

/** Room for a full list, so cards side by side end level. */
const heightClassName = "md:min-h-58";

const rowClassName =
  "-mx-2 block w-[calc(100%+1rem)] max-w-none! rounded-(--control-radius) px-2 py-1.5";
const buttonClassName = cn(
  rowClassName,
  "hover:bg-muted focus-visible:ring-ring cursor-pointer text-start transition-colors outline-none focus-visible:ring-2",
);

/** Shares of a whole as rows with a bar each. `items` come largest first. */
export function AllocationList({ items }: { items: AllocationListItem[] }) {
  const { t } = useTranslation();
  const { formatCompactAmount } = useAmountFormatting();
  const { formatPercent } = useNumberFormatting();
  const { isBalanceHidden } = useBalancePrivacy();
  const [showAll, setShowAll] = useState(false);

  const total = items.reduce((sum, item) => sum + item.value, 0);
  const percent = (value: number) => formatPercent(total > 0 ? value / total : 0, { digits: 1 });
  // One leftover row takes no more room than the row that would stand for it.
  const rest = items.length > TOP_N + 1 ? items.slice(TOP_N) : [];
  const shown = rest.length > 0 && !showAll ? items.slice(0, TOP_N) : items;

  return (
    <ul className={heightClassName}>
      {shown.map((item) => {
        const row = (
          <>
            <span className="flex items-baseline gap-2 text-sm">
              <span className="min-w-0 flex-1 truncate" title={item.name}>
                {item.name}
              </span>
              <span className="text-muted-foreground text-xs tabular-nums">
                {isBalanceHidden ? "••••" : formatCompactAmount(item.value, item.currency)}
              </span>
              <span className="min-w-12 text-end font-medium tabular-nums">
                {percent(item.value)}
              </span>
            </span>
            <span className="bg-muted mt-1 block h-1" aria-hidden="true">
              <span
                className="bg-chart-1 block h-full"
                style={{ width: `${total > 0 ? (item.value / total) * 100 : 0}%` }}
              />
            </span>
          </>
        );
        return (
          <li key={item.id}>
            {item.onSelect ? (
              <button
                type="button"
                className={buttonClassName}
                onClick={(event) => {
                  // The card behind the row has its own click.
                  event.stopPropagation();
                  item.onSelect?.();
                }}
              >
                {row}
              </button>
            ) : (
              <div className={rowClassName}>{row}</div>
            )}
          </li>
        );
      })}
      {rest.length > 0 && (
        <li>
          <button
            type="button"
            aria-expanded={showAll}
            className={cn(buttonClassName, "text-muted-foreground flex items-center gap-1 text-sm")}
            onClick={(event) => {
              event.stopPropagation();
              setShowAll(!showAll);
            }}
          >
            <span className="min-w-0 truncate">
              {showAll
                ? t("insights:insights.explorer.show_less")
                : t("insights:insights.explorer.other_units", { count: rest.length })}
            </span>
            <Icons.ChevronDown className={cn("size-3.5 shrink-0", showAll && "rotate-180")} />
            {!showAll && (
              <span className="ms-auto tabular-nums">
                {percent(rest.reduce((sum, item) => sum + item.value, 0))}
              </span>
            )}
          </button>
        </li>
      )}
    </ul>
  );
}

export function AllocationListSkeleton() {
  return (
    <div className={cn("space-y-3 py-1.5", heightClassName)}>
      {[0, 1, 2, 3].map((index) => (
        <Skeleton key={index} className="h-6 w-full" />
      ))}
    </div>
  );
}
