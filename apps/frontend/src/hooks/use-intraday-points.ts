import { getIntradayQuotes, getIntradayValuations } from "@/adapters";
import { QueryKeys } from "@/lib/query-keys";
import type { AccountScope } from "@/lib/types";
import { useQuery } from "@tanstack/react-query";

/** An asset's points from `startDate` on; none are read without a date. */
export function useIntradayQuotes(assetId: string, startDate: string | undefined) {
  return useQuery({
    queryKey: [QueryKeys.QUOTE_HISTORY, assetId, "intraday", startDate],
    queryFn: () => getIntradayQuotes(assetId, startDate!),
    enabled: !!assetId && !!startDate,
  }).data;
}

/** A scope's summed points from `startDate` on; none are read without a date. */
export function useIntradayValuations(filter: AccountScope, startDate: string | undefined) {
  return useQuery({
    queryKey: [...QueryKeys.valuationHistory(filter), "intraday", startDate],
    queryFn: () => getIntradayValuations(filter, startDate!),
    enabled: !!startDate,
  }).data;
}
