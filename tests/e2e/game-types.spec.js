// Topics, Survival, Blitz and Party.
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { matchesTopic } from "../../src/lib/topics.js";
import * as h from "./helpers.js";

const bank = JSON.parse(readFileSync(new URL("../../data/questions.json", import.meta.url), "utf8"));
const chip = (page, kind, root = "#welcome") => page.locator(`${root} [data-chip="${kind}"]`);

async function chooseGame(page, type) {
  await chip(page, "type").click();
  await page.locator(`[data-type="${type}"]`).click();
  await expect(page.locator("#type-sheet")).toBeHidden();
}

async function chooseTopic(page, topic) {
  await chip(page, "topic").click();
  await page.locator(`[data-topic="${topic}"]`).click();
  await expect(page.locator("#topic-sheet")).toBeHidden();
}

/** The bank's questions with this answer set (the blank in a question changes its text on screen). */
async function onScreen(page) {
  const options = (await page.locator("#options .option").evaluateAll((all) => all.map((o) => o.dataset.answer))).sort().join("|");
  return bank.filter((q) => [...q.opts].sort().join("|") === options);
}

test("a topic limits the round to that part of the Bible, and is remembered", async ({ page }) => {
  await h.openApp(page);
  await expect(chip(page, "topic")).toHaveText("Whole Bible");
  await chooseTopic(page, "prophets");
  await page.reload();
  await h.waitForReady(page);
  await expect(chip(page, "topic")).toHaveText("Prophets");
  await h.startNormalGame(page);
  for (let i = 0; i < 10; i++) {
    expect((await onScreen(page)).some((q) => matchesTopic(q, "prophets"))).toBe(true);
    await h.answer(page, { correct: true });
  }
  await h.expectSummary(page);
  await expect(page.locator(".summary-eyebrow")).toHaveText("Prophets");
});

test("Survival ends at the first miss and saves the longest run", async ({ page }) => {
  await h.openApp(page);
  await chooseGame(page, "survival");
  await expect(page.locator("#mode-chip")).toBeHidden(); // it sets its own difficulty
  await h.startNormalGame(page);
  await expect(page.locator("#difficulty-tag")).toHaveText("Easy");
  for (let i = 0; i < 12; i++) await h.answer(page, { correct: true });
  await expect(page.locator("#difficulty-tag")).toHaveText("Hard"); // 5 easy and 7 medium are done
  await expect(page.locator(".turn-chip")).toContainText("12 right");
  await h.answer(page, { correct: false });
  await h.expectSummary(page);
  await expect(page.locator(".summary-score")).toHaveAttribute("aria-label", "12 right in a row");
  await expect(page.locator(".summary-headline")).toContainText("New best run");
  await page.clock.runFor(16_000);

  // A shorter run (out of time on the first question) leaves the best alone.
  await page.locator("#restart-same").click();
  await h.finishCountdown(page);
  await page.clock.runFor(35_000);
  await h.expectSummary(page);
  await expect(page.locator(".summary-points")).toContainText("Best 12");
  await page.clock.runFor(16_000);
  await h.goHomeFromSummary(page);
  await h.openScores(page);
  await expect(page.locator(".stat-card", { hasText: "Best Survival run" })).toContainText("12");
  await expect(page.locator(".stat-card", { hasText: "Games played" })).toContainText("0"); // Classic only
});

test("Blitz gives 10 seconds a question and keeps its own best score", async ({ page }) => {
  await h.openApp(page);
  await chooseGame(page, "blitz");
  await h.startNormalGame(page);
  expect(Number(await page.locator("#timer-display").textContent())).toBeLessThanOrEqual(10);
  await page.clock.runFor(10_500);
  await expect(page.locator("#feedback")).toContainText("Time's up!");
  await page.clock.runFor(2000);
  for (let i = 1; i < 10; i++) await h.answer(page, { correct: true });
  await h.expectSummary(page);
  await expect(page.locator(".summary-eyebrow")).toHaveText("Blitz");
  await expect(page.locator(".summary-points")).toContainText("New best!");
  await expect(page.locator(".summary-dots .pdot")).toHaveCount(10);
});

test("Party: players take turns on one device, and nobody's own progress changes", async ({ page }) => {
  await h.openApp(page);
  const before = await h.readProfile(page);
  await chip(page, "type").click();
  await page.locator('[data-type="party"]').click();
  await expect(page.locator("#party-start")).toBeDisabled(); // one player isn't a party
  await page.locator("#party-guest-input").fill("Sarah");
  await page.locator(".party-add").click();
  await page.locator("#party-guest-input").fill("sarah");
  await page.locator(".party-add").click();
  await expect(page.locator("#party-message")).toContainText("already on the list");
  await page.locator('[data-length="3"]').click();
  await page.locator("#party-start").click();

  for (let i = 0; i < 6; i++) {
    const sarah = i % 2 === 1;
    await expect(page.locator("#party-turn-name")).toHaveText(sarah ? "Sarah" : before.name);
    await expect(page.locator("#question")).toBeHidden(); // no head start
    await page.locator("#party-ready-btn").click();
    await expect(page.locator(".turn-chip")).toContainText(`${Math.floor(i / 2) + 1} of 3`);
    await h.answer(page, { correct: sarah });
  }
  await h.expectSummary(page);
  await expect(page.locator(".summary-headline")).toHaveText("Sarah wins!");
  await expect(page.locator(".party-standings li")).toHaveCount(2);
  await expect(page.locator(".party-standings li").first()).toContainText("3 of 3 right");
  await page.locator("#summary-review-btn").click();
  await expect(page.locator(".review-player").nth(1)).toHaveText("Sarah");
  await page.locator("#review-continue").click();
  await h.goHomeFromSummary(page);
  expect((await h.readProfile(page)).levelPoints).toBe(before.levelPoints);
  await expect(page.locator("#practice-card-count")).toBeEmpty(); // misses aren't added to Practice
  await h.openScores(page);
  await expect(page.locator(".stat-card", { hasText: "Best streak" })).toContainText("0");
});

test("a party can be ended between turns", async ({ page }) => {
  await h.openApp(page);
  await chip(page, "type").click();
  await page.locator('[data-type="party"]').click();
  await page.locator("#party-guest-input").fill("Sarah");
  await page.locator(".party-add").click();
  await page.locator("#party-start").click();
  await page.locator("#party-end-btn").click();
  await page.locator("#quit-keep-btn").click();
  await expect(page.locator("#party-ready-btn")).toBeVisible();
  await page.locator("#party-end-btn").click();
  await page.locator("#quit-confirm-btn").click();
  await expect(page.locator("#start-btn")).toBeVisible();
  await h.startNormalGame(page); // and a normal round still works
});
