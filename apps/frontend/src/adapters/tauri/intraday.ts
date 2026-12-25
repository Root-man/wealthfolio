import type { IntradayPoint } from "@/lib/intraday";
import type { AccountScope } from "@/lib/types";

// Only the web server records points within the day: the charts stay daily here.
export const getIntradayQuotes = (_assetId: string, _startDate: string): Promise<IntradayPoint[]> =>
  Promise.resolve([]);

export const getIntradayValuations = (
  _filter: AccountScope,
  _startDate: string,
): Promise<IntradayPoint[]> => Promise.resolve([]);
