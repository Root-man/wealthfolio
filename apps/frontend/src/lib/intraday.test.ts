// @vitest-environment node

import { describe, expect, it } from "vitest";
import { intradayBaseDay, withIntradayPoints, type IntradayPoint } from "./intraday";

const point = (day: string, time: string, value: number): IntradayPoint => ({
  recordedAt: `${day}T${time}:00.000Z`,
  day,
  value,
  currency: "USD",
});

describe("intraday points", () => {
  it("starts from the previous close and falls back to the daily price", () => {
    const daily = [
      { day: "2026-12-21", value: 1 },
      { day: "2026-12-22", value: 2 },
      { day: "2026-12-23", value: 3 },
      { day: "2026-12-24", value: 4 },
    ];
    const rows = withIntradayPoints(
      daily,
      (row) => row.day,
      "2026-12-22",
      [
        // The base day shows its close, not its points.
        point("2026-12-22", "15:00", 20),
        point("2026-12-24", "15:00", 40),
        point("2026-12-24", "16:00", 41),
      ],
      ({ value }, row) => ({ ...row, value }),
    );
    expect(rows.map(({ day, value }) => [day, value])).toEqual([
      ["2026-12-22", 2],
      ["2026-12-23", 3],
      ["2026-12-24", 40],
      ["2026-12-24", 41],
    ]);
  });

  it("covers the latest session on 1D, and nothing beyond a week on 1W", () => {
    const sunday = new Date(2026, 11, 27, 12);
    expect(intradayBaseDay("1D", "2026-12-25", sunday)).toBe("2026-12-24");
    expect(intradayBaseDay("1D", "2024-01-02", sunday)).toBe("2026-12-26");
    expect(intradayBaseDay("1D", undefined, sunday)).toBe("2026-12-26");
    expect(intradayBaseDay("1W", "2026-12-25", sunday)).toBe("2026-12-20");
    expect(intradayBaseDay("1M", "2026-12-25", sunday)).toBeUndefined();
  });
});
