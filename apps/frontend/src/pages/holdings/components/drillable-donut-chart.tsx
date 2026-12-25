import { localizeAllocation } from "@/lib/taxonomy-labels";
import { AllocationBreadcrumb } from "@/components/allocation-breadcrumb";
import { useDrillDownState } from "@/hooks/use-drill-down-state";
import { namedChildren } from "@/lib/allocation-children";
import type { TaxonomyAllocation, CategoryAllocation } from "@/lib/types";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Skeleton,
  Empty,
  EmptyHeader,
  EmptyDescription,
} from "@wealthfolio/ui";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { AllocationList, AllocationListSkeleton } from "./allocation-list";

interface DrillableDonutChartProps {
  title: string;
  allocation?: TaxonomyAllocation;
  baseCurrency?: string;
  isLoading?: boolean;
  onCategoryClick?: (categoryId: string, categoryName: string) => void;
  onCardClick?: () => void;
}

/**
 * A taxonomy's categories as a ranked list with drill-down.
 * At root level, shows top-level categories from TaxonomyAllocation.
 * When drilled, shows children from allocation.categories[].children.
 */
export function DrillableDonutChart({
  title,
  allocation: sourceAllocation,
  baseCurrency = "USD",
  isLoading,
  onCategoryClick,
  onCardClick,
}: DrillableDonutChartProps) {
  const { t } = useTranslation();
  const allocation = useMemo(
    () => (sourceAllocation ? localizeAllocation(t, sourceAllocation) : undefined),
    [sourceAllocation, t],
  );
  const { path, drillDown, navigateTo, isAtRoot } = useDrillDownState();

  // Find category by ID from allocation
  const findCategory = (categoryId: string): CategoryAllocation | undefined => {
    return allocation?.categories?.find((cat) => cat.categoryId === categoryId);
  };

  // Root level data from allocation
  const rootData = useMemo(() => {
    if (!allocation?.categories?.length) return [];

    return allocation.categories
      .filter((cat) => cat.value > 0)
      .map((cat) => ({
        id: cat.categoryId,
        name: cat.categoryName,
        value: cat.value,
        currency: baseCurrency,
      }))
      .sort((a, b) => b.value - a.value);
  }, [allocation, baseCurrency, t]);

  // Drilled-down data from allocation.categories[].children
  const drilledData = useMemo(() => {
    if (path.length === 0) return [];

    const currentCategoryId = path[path.length - 1].id;
    const category = findCategory(currentCategoryId);

    if (!category?.children?.length) return [];

    return namedChildren(category, (name) =>
      t("common:allocation_other_in_category", { category: name }),
    )
      .filter((child) => child.value > 0)
      .map((child) => ({
        id: child.categoryId,
        name: child.categoryName,
        value: child.value,
        currency: baseCurrency,
      }))
      .sort((a, b) => b.value - a.value);
  }, [path, allocation, baseCurrency, t]);

  // The drilled category can empty out while the chart stays mounted (account scope
  // changed, re-classification) — return to the categories instead of an empty level.
  if (!isAtRoot && !isLoading && drilledData.length === 0) {
    navigateTo(0);
  }

  const data = (isAtRoot ? rootData : drilledData).map((item) => ({
    ...item,
    onSelect: () => {
      // At the root, a category with children opens them; anything else opens the sheet.
      if (isAtRoot && findCategory(item.id)?.children?.length) drillDown(item.id, item.name);
      else onCategoryClick?.(item.id, item.name);
    },
  }));

  if (isLoading) {
    return (
      <Card className="overflow-hidden backdrop-blur-sm">
        <CardHeader className="px-5 pt-5 pb-1">
          <Skeleton className="h-4 w-30" />
        </CardHeader>
        <CardContent className="px-5 pt-0 pb-5">
          <AllocationListSkeleton />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card
      className="hover:bg-muted/50 cursor-pointer overflow-hidden backdrop-blur-sm transition-colors"
      onClick={onCardClick}
    >
      <CardHeader className="px-5 pt-5 pb-1">
        {isAtRoot ? (
          <CardTitle className="text-muted-foreground text-xs font-semibold tracking-[0.18em] uppercase">
            {title}
          </CardTitle>
        ) : (
          <div onClick={(e) => e.stopPropagation()}>
            <AllocationBreadcrumb
              path={path.map((item) => ({
                ...item,
                name:
                  allocation?.categories
                    .flatMap((c) => [c, ...(c.children ?? [])])
                    .find((c) => c.categoryId === item.id)?.categoryName ?? item.name,
              }))}
              rootLabel={title}
              onNavigate={navigateTo}
            />
          </div>
        )}
      </CardHeader>
      <CardContent className="px-5 pt-0 pb-5">
        {data.length > 0 ? (
          <AllocationList key={path.at(-1)?.id} items={data} />
        ) : (
          <Empty className="max-h-40">
            <EmptyHeader>
              <EmptyDescription>
                {t("holdings:no_typed_data_available", { type: title.toLowerCase() })}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </CardContent>
    </Card>
  );
}
