import { expect, test } from "@playwright/test";

for (const width of [320, 1280]) {
  for (const values of ["100,150,120", "-100,-80,-90", "-100,50,100", "-100,-100,-100", "0,0,0"]) {
    test(`history draws a line with value labels at ${width}px for ${values}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1100 });
      await page.goto(`/e2e/net-worth/?chart=${values}&locale=en-US&language=en`);
      const chart = page.getByRole("region", { name: "Net worth history" });
      const curve = chart.locator(".recharts-area-curve");
      await expect(curve).toBeAttached();
      // The line takes the theme's net-worth colour, which must resolve to a real colour.
      await expect(curve).toHaveAttribute("stroke", "var(--net-worth)");
      expect(await curve.evaluate((path) => getComputedStyle(path).stroke)).toMatch(
        /^(rgb|oklab|oklch|color)\(/,
      );
      // Flat and all-negative ranges get a readable scale too.
      const valueLabels = chart.locator(".recharts-yAxis-tick-labels text");
      expect(await valueLabels.count()).toBeGreaterThanOrEqual(2);
      const plot = await chart.locator(".recharts-surface").boundingBox();
      for (const label of await valueLabels.all()) {
        expect((await label.boundingBox())!.y).toBeGreaterThanOrEqual(plot!.y);
      }
      const zeroLine = chart.locator(".recharts-reference-line");
      if (values === "-100,50,100") {
        await expect(zeroLine.locator("line")).toHaveAttribute("stroke-dasharray", "4 4");
        await expect(valueLabels.getByText("0", { exact: true })).toBeVisible();
      } else {
        await expect(zeroLine).toHaveCount(0);
      }
      const path = await curve.getAttribute("d");
      expect(path).not.toMatch(/NaN|Infinity/);
      // Recharts animates the reveal using an SVG clipping rectangle.
      await expect
        .poll(async () =>
          chart
            .locator('clipPath[id^="animationClipPath"] rect')
            .evaluateAll((rects) =>
              rects.every(
                (rect) =>
                  Number(rect.getAttribute("width")) >=
                  (rect.ownerSVGElement?.clientWidth ?? Infinity) - 1,
              ),
            ),
        )
        .toBe(true);
      await page.screenshot({ path: test.info().outputPath("chart.png") });
    });
  }
}
