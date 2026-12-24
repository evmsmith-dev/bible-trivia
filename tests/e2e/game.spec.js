import { test, expect } from "@playwright/test";
import * as h from "./helpers.js";

test.describe("normal game", () => {
  test.beforeEach(async ({ page }) => {
    await h.openApp(page);
  });

  test("a perfect round reaches the summary with the score, review and saved history", async ({ page }) => {
    await h.startNormalGame(page);
    await expect(page.locator("#progress")).toContainText("Question 1 of 10");
    await h.playRound(page, { correctAnswers: 10 });

    // No "review this round?" question: the round goes straight to the summary.
    const summary = page.locator("#summary");
    await expect(summary).toBeVisible();
    await expect(page.locator(".summary-headline")).toHaveText(/^Perfect round, .+!$/);
    await expect(page.locator(".summary-score")).toHaveAttribute("aria-label", "10 of 10 right, 100%");
    await expect(page.locator(".summary-score-big")).toHaveText("10");
    await expect(page.locator(".score-ring")).toHaveClass(/is-perfect/); // a gold ring for a perfect round
    await expect(page.locator(".summary-dots .pdot.done")).toHaveCount(10);
    const score = Number((await page.locator("#summary-points").textContent()).replace(/,/g, ""));
    expect(score).toBeGreaterThan(1000);

    // First game with points is a new high score.
    await expect(page.locator("#highscore-celebration")).toBeVisible();
    await page.clock.runFor(5000);

    // Review Answers opens the review from the summary, and Back returns to it.
    await page.locator("#summary-review-btn").click();
    await expect(page.locator("#round-review .review-card")).toHaveCount(10);
    await expect(page.locator("#round-review .review-result-badge.correct")).toHaveCount(10);
    await page.locator("#review-continue").click();
    await expect(summary).toBeVisible();
    await expect(page.locator("#highscore-celebration")).toBeHidden(); // celebrations don't replay

    // History and top score survive a reload.
    await page.reload();
    await h.waitForReady(page);
    await h.openScores(page);
    await expect(page.locator(".score-list")).toContainText(score.toLocaleString("en-US"));
    await expect(page.locator(".game-list").first()).toContainText("10/10");
  });

  test("a wrong answer highlights exactly one correct option and breaks the streak", async ({ page }) => {
    await h.startNormalGame(page);
    // The streak chip in the top bar appears once a streak is going (2 in a row).
    await expect(page.locator("#streak-hud")).not.toHaveClass(/is-showing/);
    await h.answer(page, { correct: true });
    await expect(page.locator("#streak-hud")).not.toHaveClass(/is-showing/);
    await h.answer(page, { correct: true });
    await expect(page.locator("#streak-hud")).toHaveClass(/is-showing/);
    await expect(page.locator("#streak-hud-count")).toHaveText("2");
    await h.answer(page, { correct: true });
    await expect(page.locator("#streak-hud-count")).toHaveText("3 · +25"); // the bonus starts at 3

    await h.waitForAnswers(page);
    await page.locator('#options .option[data-correct="false"]').first().click();
    await expect(page.locator("#options .option.correct")).toHaveCount(1);
    await expect(page.locator('#options .option.correct')).toHaveAttribute("data-correct", "true");
    await expect(page.locator("#options .option.incorrect")).toHaveCount(1);
    await expect(page.locator("#streak-hud")).not.toHaveClass(/is-showing/);
  });

  test("progress dots show a check for right answers and a cross for wrong ones", async ({ page }) => {
    await h.startNormalGame(page);
    const dots = page.locator("#progress-dots span");
    await expect(dots.nth(0)).toHaveClass(/current/);

    await h.waitForAnswers(page);
    await page.locator('#options .option[data-correct="true"]').click();
    await expect(dots.nth(0)).toHaveClass(/done/); // shown right away, before moving on
    await page.clock.runFor(3000);

    await h.waitForAnswers(page);
    await page.locator('#options .option[data-correct="false"]').first().click();
    await expect(dots.nth(1)).toHaveClass(/missed/);
    await page.clock.runFor(3000);

    await page.clock.runFor(26000); // let question 3 time out
    await expect(dots.nth(2)).toHaveClass(/missed/);
    await page.clock.runFor(3000);
    await expect(dots.nth(3)).toHaveClass(/current/);
    await expect(dots.nth(4)).toHaveClass(/pending/);
  });

  test("running out of time counts as incorrect and advances", async ({ page }) => {
    await h.startNormalGame(page);
    await page.clock.runFor(26000); // medium mode: 25 seconds
    await expect(page.locator("#feedback")).toHaveClass(/timeout/);
    await expect(page.locator("#feedback")).toContainText("Time's up!");
    await expect(page.locator("#feedback")).toContainText("Answer:");
    await expect(page.locator("#options .option.correct")).toHaveCount(1);
    await page.clock.runFor(3000);
    await expect(page.locator("#progress")).toContainText("Question 2 of 10");
  });

  test("the game keeps working when the confetti library cannot load", async ({ page }) => {
    await page.route(/confetti/, (route) => route.abort());
    await page.reload();
    await h.waitForReady(page);
    await h.startNormalGame(page);
    await h.answer(page, { correct: true });
    await expect(page.locator("#progress")).toContainText("Question 2 of 10");
    await expect(page.locator("#progress")).toContainText("Correct: 1");
    await expect(page.locator("#score-display")).not.toHaveText("0");
    await expect(page.locator("#daily-tag")).toBeHidden();
  });

  test("the points pop-up shows the breakdown between the question and the answers", async ({ page }) => {
    await h.startNormalGame(page);
    await h.waitForAnswers(page);
    await page.locator('#options .option[data-correct="true"]').click();
    const feedback = page.locator("#feedback");
    await expect(feedback).toContainText(/\+\d+ pts/);
    await expect(feedback).toContainText("+100 base");
    await expect(feedback).toContainText("speed");
    const popup = await feedback.boundingBox();
    const options = await page.locator("#options").boundingBox();
    const timer = await page.locator(".timer-row").boundingBox();
    // Never over the answers, and never over the top bar (score, streak and timer).
    expect(popup.y + popup.height).toBeLessThanOrEqual(options.y + 1);
    expect(popup.y).toBeGreaterThanOrEqual(timer.y + timer.height - 1);
  });

  test("answered buttons show a ✓ on the right answer and a ✗ on a wrong pick", async ({ page }) => {
    await h.startNormalGame(page);
    await h.waitForAnswers(page);
    await page.locator('#options .option[data-correct="false"]').first().click();
    const mark = (selector) => page.locator(selector).evaluate((button) => getComputedStyle(button, "::after").maskImage || getComputedStyle(button, "::after").webkitMaskImage);
    expect(await mark("#options .option.correct")).toContain("M20 6");
    expect(await mark("#options .option.incorrect")).toContain("M18 6");
  });

  test("new rounds avoid questions seen recently", async ({ page }) => {
    const seen = new Set();
    let repeats = 0;
    for (let round = 0; round < 3; round++) {
      if (round === 0) await h.startNormalGame(page);
      for (let i = 0; i < 10; i++) {
        const text = await page.locator("#question").textContent();
        if (seen.has(text)) repeats++;
        seen.add(text);
        await h.answer(page, { correct: false });
      }
      await h.expectSummary(page);
      await page.locator("#restart-same").click();
      await h.finishCountdown(page);
    }
    expect(repeats).toBe(0);
    // Remembered across reloads.
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("bibleTriviaPlayer_primary_recentQuestionIds")).length)).toBe(31);
  });

  test("number keys 1-4 answer the question", async ({ page }) => {
    await h.startNormalGame(page);
    await h.waitForAnswers(page);
    await page.keyboard.press("1");
    await expect(page.locator("#options .option.grayed, #options .option.correct").first()).toBeVisible();
    await page.clock.runFor(3000);
    await expect(page.locator("#progress")).toContainText("Question 2 of 10");
  });

  test("Play again keeps the streak bonus; Home resets it", async ({ page }) => {
    await h.startNormalGame(page);
    await h.playRound(page, { correctAnswers: 10 });
    await h.expectSummary(page);
    await page.clock.runFor(5000);
    await expect(page.locator(".streak-carryover-banner")).toBeVisible();

    await page.locator("#restart-same").click();
    await h.finishCountdown(page);
    await expect(page.locator("#streak-hud-count")).toHaveText("10 · +260");

    await h.playRound(page, { correctAnswers: 0 });
    await h.expectSummary(page);
    await page.clock.runFor(5000);
    await h.goHomeFromSummary(page);
    await h.startNormalGame(page);
    await expect(page.locator("#streak-hud")).not.toHaveClass(/is-showing/);
  });
});

test("the summary ring and Review Answers mark how each question went", async ({ page }) => {
  await h.openApp(page);
  await h.startNormalGame(page);
  // Q1 right, Q2 wrong, Q3 runs out of time, the rest right: 8 of 10.
  await h.answer(page, { correct: true });
  await h.answer(page, { correct: false });
  await h.waitForAnswers(page);
  await page.clock.runFor(30_000);
  await page.clock.runFor(3_000);
  for (let i = 3; i < 10; i++) await h.answer(page, { correct: true });
  await h.expectSummary(page);
  await expect(page.locator(".score-ring")).toHaveClass(/is-good/);
  await expect(page.locator(".score-ring")).toHaveAttribute("style", /--share:0\.800/);
  await page.clock.runFor(16_000);

  await page.locator("#summary-review-btn").click();
  await expect(page.locator("#round-review-subtitle")).toHaveText("8 right · 2 to look over, marked in red.");
  const cards = page.locator("#round-review .review-card");
  await expect(cards.nth(0)).toHaveClass(/is-correct/);
  await expect(cards.nth(0).locator(".review-answer")).toHaveCount(1); // right answers stay compact
  await expect(cards.nth(1)).toHaveClass(/is-wrong/);
  await expect(cards.nth(1).locator(".review-answer.is-yours s")).toHaveCount(1); // your answer, struck through
  await expect(cards.nth(1).locator(".review-answer.is-right")).toContainText("Answer");
  await expect(cards.nth(2).locator(".review-answer.is-yours")).toHaveText("Ran out of time");
  await expect(cards.nth(1).locator(".review-result-badge")).toHaveAttribute("aria-label", "Incorrect");
});

