import { test, expect } from "@playwright/test";
import * as h from "./helpers.js";

// Records the notes the game plays, in place of real audio.
async function recordSounds(page) {
  await page.addInitScript(() => {
    window.__notes = [];
    class FakeParam {
      setValueAtTime(value) { window.__notes.push(Math.round(value)); return this; }
      exponentialRampToValueAtTime() { return this; }
    }
    class FakeNode {
      constructor() { this.frequency = new FakeParam(); this.gain = { setValueAtTime() {}, exponentialRampToValueAtTime() {} }; }
      connect(node) { return node; }
      start() {}
      stop() {}
    }
    window.AudioContext = class {
      constructor() { this.state = "running"; this.currentTime = 0; this.destination = {}; }
      resume() { return Promise.resolve(); }
      createOscillator() { return new FakeNode(); }
      createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (node) => node }; }
    };
  });
}
const notes = (page) => page.evaluate(() => window.__notes.splice(0));

test("sounds play for the countdown, right and wrong answers, and the end of a round", async ({ page }) => {
  await recordSounds(page);
  await h.openApp(page);
  await page.locator("#start-btn").click();
  expect(await notes(page)).toContain(880); // countdown tick
  await h.finishCountdown(page);
  await notes(page);

  await h.waitForAnswers(page);
  await page.locator('#options .option[data-correct="true"]').click();
  expect(await notes(page)).toEqual(expect.arrayContaining([659, 1047])); // the rising "right" chime
  await page.clock.runFor(4000);

  await h.waitForAnswers(page);
  await page.locator('#options .option[data-correct="false"]').first().click();
  expect(await notes(page)).toContain(220); // the low "wrong" tone

  await page.clock.runFor(4000);
  for (let i = 2; i < 10; i++) await h.answer(page, { correct: true });
  await h.expectSummary(page);
  expect(await notes(page)).toEqual(expect.arrayContaining([523, 659, 784, 1047])); // end-of-round chord
});

test("the Sound setting turns every sound off, and is remembered", async ({ page }) => {
  await recordSounds(page);
  await h.openApp(page);
  await h.openSettings(page);
  await expect(page.locator('.sound-btn[data-value="on"]')).toHaveAttribute("aria-pressed", "true");
  await page.locator('.sound-btn[data-value="off"]').click();
  await expect(page.locator('.sound-btn[data-value="off"]')).toHaveAttribute("aria-pressed", "true");
  await h.backToHome(page);
  await notes(page);

  await h.startNormalGame(page);
  await h.waitForAnswers(page);
  await page.locator('#options .option[data-correct="true"]').click();
  expect(await notes(page)).toEqual([]);

  await page.reload();
  await h.waitForReady(page);
  await h.openSettings(page);
  await expect(page.locator('.sound-btn[data-value="off"]')).toHaveAttribute("aria-pressed", "true");
  // Turning it back on plays a sample.
  await page.locator('.sound-btn[data-value="on"]').click();
  expect(await notes(page)).toEqual(expect.arrayContaining([659, 1047]));
});
