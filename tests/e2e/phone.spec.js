import { test, expect } from "@playwright/test";
import * as h from "./helpers.js";

const overflow = (page) => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);

async function reachSummary(page, { wrong = 3 } = {}) {
  await h.startNormalGame(page);
  await h.playRound(page, { correctAnswers: 10 - wrong });
  await h.expectSummary(page);
  await expect(page.locator("#summary")).toBeVisible();
  await page.clock.runFor(8000); // let any celebration finish
}

test.describe("screens fit without scrolling", () => {
  test("the summary fits an iPhone SE screen", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await h.openApp(page);
    await reachSummary(page);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  for (const [name, width, height] of [["a small phone held sideways", 667, 375], ["an iPhone held sideways", 844, 390]]) {
    test(`home, game and summary fit ${name}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await h.openApp(page);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await reachSummary(page);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await page.locator("#restart-same").click();
      await h.finishCountdown(page);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  }
});

test.describe("leaving the app mid-question", () => {
  async function setHidden(page, hidden) {
    await page.evaluate((isHidden) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (isHidden ? "hidden" : "visible") });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  }

  test("pauses the timer and covers the question until Resume", async ({ page }) => {
    await h.openApp(page);
    await h.startNormalGame(page);
    await page.clock.runFor(3000);
    const before = Number(await page.locator("#timer-display").textContent());

    await setHidden(page, true);
    await page.clock.runFor(60_000); // far longer than any question's time limit
    await setHidden(page, false);

    await expect(page.locator("#pause-overlay")).toBeVisible();
    await expect(page.locator("#progress")).toContainText("Question 1 of 10");
    expect(Number(await page.locator("#timer-display").textContent())).toBe(before);

    await page.locator("#pause-resume-btn").click();
    await expect(page.locator("#pause-overlay")).toBeHidden();
    await page.clock.runFor(2000);
    expect(Number(await page.locator("#timer-display").textContent())).toBeLessThan(before);
    await h.answer(page, { correct: true });
    await expect(page.locator("#progress")).toContainText("Correct: 1");
  });

  test("does nothing once the question is answered", async ({ page }) => {
    await h.openApp(page);
    await h.startNormalGame(page);
    await h.waitForAnswers(page);
    await page.locator('#options .option[data-correct="true"]').click();
    await setHidden(page, true);
    await page.clock.runFor(3000);
    await expect(page.locator("#pause-overlay")).toBeHidden();
    await expect(page.locator("#progress")).toContainText("Question 2 of 10");
  });
});

test.describe("vibration", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      window.__vibrations = [];
      Object.defineProperty(navigator, "vibrate", { configurable: true, value: (pattern) => { window.__vibrations.push(pattern); return true; } });
    });
    await h.openApp(page);
  });

  test("a tap on Go, one crisp tap for right, a double buzz for wrong, a long buzz for time up", async ({ page }) => {
    await h.startNormalGame(page);
    await h.answer(page, { correct: true });
    await h.answer(page, { correct: false });
    await h.waitForAnswers(page);
    await page.clock.runFor(21_000);
    expect(await page.evaluate(() => window.__vibrations)).toEqual([15, 30, [70, 60, 70], 180]);
  });

  test("can be turned off in Settings", async ({ page }) => {
    await h.openSettings(page);
    await expect(page.locator("#vibration-setting")).toBeVisible();
    const vibrationSwitch = page.getByRole("switch", { name: "Vibration" });
    await expect(vibrationSwitch).toHaveAttribute("aria-checked", "true");
    await vibrationSwitch.click();
    await expect(vibrationSwitch).toHaveAttribute("aria-checked", "false");
    await page.keyboard.press("Escape");
    await page.evaluate(() => { window.__vibrations = []; });

    await h.startNormalGame(page);
    await h.answer(page, { correct: true });
    expect(await page.evaluate(() => window.__vibrations)).toEqual([]);
  });
});

test("the vibration setting is hidden on devices that can't vibrate", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "vibrate", { configurable: true, value: undefined });
  });
  await h.openApp(page);
  await h.openSettings(page);
  await expect(page.locator("#vibration-setting")).toBeHidden();
});

test("the game fits the real window even when the browser reports a taller screen", async ({ page }) => {
  // Some Android phones report a CSS screen height (dvh) taller than the window the app gets.
  // Recreate that: the browser says 915px, but the app really has 795px.
  // The real height is measured before the round starts, as on a phone, so long questions are
  // shrunk to fit it (whichever questions the round happens to pick).
  await page.setViewportSize({ width: 412, height: 915 });
  await h.openApp(page);
  const realHeight = 795;
  await page.evaluate((px) => document.documentElement.style.setProperty("--app-vh", `${px / 100}px`), realHeight);
  await h.startNormalGame(page);

  const card = await page.locator("#question-container").boundingBox();
  const lastAnswer = await page.locator("#options .option").last().boundingBox();
  expect(card.y + card.height).toBeLessThanOrEqual(realHeight);
  expect(lastAnswer.y + lastAnswer.height).toBeLessThanOrEqual(realHeight);
});

test("the measured window height is set before the app starts", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await h.openApp(page);
  expect(await page.evaluate(() => document.documentElement.style.getPropertyValue("--app-vh"))).toBe("7px");
  await page.setViewportSize({ width: 390, height: 600 });
  await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue("--app-vh"))).toBe("6px");
});

test("the summary spreads over the whole screen on a tall phone", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 795 });
  await h.openApp(page);
  await reachSummary(page);
  const title = await page.locator(".summary-headline").boundingBox();
  const play = await page.locator("#restart-same").boundingBox();
  const home = await page.locator("#restart-change").boundingBox();
  const chip = await page.locator("#summary-setup-btn").boundingBox();
  expect(title.y).toBeLessThan(795 * 0.2); // the result starts near the top…
  expect(play.y + play.height).toBeGreaterThan(795 * 0.75); // …and the next step sits low, near the thumb
  expect(play.height).toBeGreaterThanOrEqual(56);
  expect(play.width).toBeGreaterThan(412 * 0.8); // one large, full-width Play
  expect(chip.y + chip.height).toBeLessThanOrEqual(play.y); // difficulty above Play…
  expect(home.y).toBeGreaterThanOrEqual(play.y + play.height); // …and Home as a smaller button below
  expect(home.height).toBeGreaterThanOrEqual(44);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test.describe("tablets", () => {
  for (const [name, width, height] of [["an iPad", 820, 1180], ["an iPad held sideways", 1180, 820]]) {
    test(`Home, game and summary fill the screen on ${name}`, async ({ page, hasTouch }) => {
      test.skip(!hasTouch, "the tablet layout is for touch screens");
      await page.setViewportSize({ width, height });
      await h.openApp(page);
      const fills = async (selector) => {
        const box = await page.locator(selector).boundingBox();
        expect(box.height).toBeGreaterThan(height * 0.9);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
      };
      await fills("#welcome");
      expect(await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize))).toBeGreaterThanOrEqual(17);
      await h.startNormalGame(page);
      await fills("#question-container");
      await h.playRound(page, { correctAnswers: 7 });
      await h.expectSummary(page);
      await page.clock.runFor(16000);
      await fills("#question-container");
    });
  }

  test("desktop browsers keep the centered card", async ({ page, hasTouch }) => {
    test.skip(hasTouch, "desktop only");
    await page.setViewportSize({ width: 1280, height: 900 });
    await h.openApp(page);
    const box = await page.locator("#welcome").boundingBox();
    expect(box.width).toBeLessThanOrEqual(560);
    expect(box.height).toBeLessThan(900 * 0.9);
  });
});
