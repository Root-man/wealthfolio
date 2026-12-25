import type { IntradayPoint } from "@/lib/intraday";
import type { AccountScope } from "@/lib/types";
import { invoke } from "./core";

/** An asset's prices recorded within the day, for the days from `startDate` on. */
export const getIntradayQuotes = (assetId: string, startDate: string): Promise<IntradayPoint[]> =>
  invoke("get_intraday_quotes", { assetId, startDate });

/** The scope's summed values recorded within the day, for the days from `startDate` on. */
export const getIntradayValuations = (
  filter: AccountScope,
  startDate: string,
): Promise<IntradayPoint[]> => invoke("get_intraday_valuations", { filter, startDate });
