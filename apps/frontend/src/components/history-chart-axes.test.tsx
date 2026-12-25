import { renderHook } from "@testing-library/react";
import { createFormatter } from "@wealthfolio/ui";
import { expect, it, vi } from "vitest";
import { historyDateAxis, roundTicks, useHistoryChartAxes } from "./history-chart-axes";

let isBalanceHidden = false;
vi.mock("@/hooks/use-balance-privacy", () => ({ useBalancePrivacy: () => ({ isBalanceHidden }) }));

const formatting = createFormatter("en-US", "UTC");
const labels = (dates: string[]) => {
  const { ticks, label } = historyDateAxis(dates, 4, formatting);
  return ticks.map((tick) => label(tick).replace(/\s/g, " "));
};

it("puts value ticks on round figures inside the domain", () => {
  expect(roundTicks([431_274, 482_900], 4)).toEqual([440_000, 460_000, 480_000]);
  expect(roundTicks([-30, 60], 4)).toEqual([0, 50]);
  expect(roundTicks([5, 5], 4)).toEqual([]);
});

it("labels days, and a day of recorded times by the hour", () => {
  expect(labels(["2026-01-05", "2026-01-06", "2026-01-07"])).toContain("Jan 6");
  const day = Array.from({ length: 8 }, (_, hour) => `2026-01-06T${10 + hour}:00:00.000Z`);
  expect(labels(["2026-01-05", ...day])).toEqual(["11:00 AM", "1:00 PM", "3:00 PM", "5:00 PM"]);
});

it("labels each day once when several days hold recorded times", () => {
  expect(
    labels([
      "2026-01-05",
      "2026-01-06T15:00:00.000Z",
      "2026-01-06T16:00:00.000Z",
      "2026-01-07T15:00:00.000Z",
      "2026-01-07T16:00:00.000Z",
      "2026-01-08",
    ]),
  ).toEqual(["Jan 6", "Jan 7", "Jan 8"]);
});

it("never repeats a value label, and masks them all when balances are hidden", () => {
  const valueLabels = (domain: [number, number]) => {
    const { y } = renderHook(() =>
      useHistoryChartAxes({ dates: ["2026-01-05"], domain, currency: "USD" }),
    ).result.current;
    return y.ticks!.map(y.tickFormatter);
  };
  expect(valueLabels([400_000, 480_000])).toEqual(["400K", "420K", "440K", "460K", "480K"]);
  expect(new Set(valueLabels([474_100, 474_500])).size).toBe(5);
  isBalanceHidden = true;
  expect(new Set(valueLabels([400_000, 480_000]))).toEqual(new Set(["••"]));
  isBalanceHidden = false;
});
