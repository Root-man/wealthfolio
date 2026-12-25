import { expect, test } from "./fixtures";
import { BASE_URL, completeOnboardingIfNeeded, gotoAppPath } from "./helpers";

test("phone dashboard tabs end above the floating navigation", async ({ page }) => {
  await completeOnboardingIfNeeded(page);
  const account = await page.request.post(`${BASE_URL}/api/v1/accounts`, {
    data: {
      name: `Dashboard end ${Date.now().toString(36)}`,
      accountType: "CASH",
      currency: "USD",
      isDefault: false,
      isActive: true,
      trackingMode: "TRANSACTIONS",
    },
  });
  expect(account.ok(), await account.text()).toBeTruthy();
  const { id: accountId } = (await account.json()) as { id: string };
  const deposit = await page.request.post(`${BASE_URL}/api/v1/activities`, {
    data: {
      accountId,
      activityType: "DEPOSIT",
      activityDate: "2024-01-02T15:00:00Z",
      amount: 1000,
      currency: "USD",
      fee: 0,
      needsReview: false,
    },
  });
  expect(deposit.ok(), await deposit.text()).toBeTruthy();

  await page.setViewportSize({ width: 375, height: 667 });
  for (const tab of ["investments", "net-worth"]) {
    await gotoAppPath(page, `/dashboard?tab=${tab}`);
    await expect(async () => {
      const layout = await page.evaluate(async () => {
        const pane = [
          ...document.querySelectorAll<HTMLElement>("[data-virtual-scroll-parent]"),
        ].find((element) => {
          const box = element.getBoundingClientRect();
          return (
            box.width > 0 && Math.abs(box.left) < 1 && element.querySelector('[data-slot="card"]')
          );
        });
        if (!pane) return null;
        pane.scrollTop = pane.scrollHeight;
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return {
          scrolls: pane.scrollHeight > pane.clientHeight,
          lastCardBottom: Math.max(
            ...[...pane.querySelectorAll('[data-slot="card"]')].map(
              (card) => card.getBoundingClientRect().bottom,
            ),
          ),
          navTop: document
            .querySelector('nav[aria-label="Primary navigation"]')!
            .getBoundingClientRect().top,
        };
      });
      expect(layout, `${tab} cards not found`).not.toBeNull();
      expect(layout!.scrolls).toBe(true);
      expect(layout!.lastCardBottom).toBeLessThanOrEqual(layout!.navTop + 1);
    }, tab).toPass({ timeout: 30_000 });
  }
});
