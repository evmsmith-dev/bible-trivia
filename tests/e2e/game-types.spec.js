// Topics, Survival, Blitz and Party.
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { matchesTopic } from "../../src/lib/topics.js";
import * as h from "./helpers.js";

const bank = JSON.parse(readFileSync(new URL("../../data/questions.json", import.meta.url), "utf8"));
const setup = (page) => page.locator("#setup-btn");

/** Picks a game and leaves the sheet open. */
async function pickGame(page, type) {
  await h.openSetup(page);
  await page.locator(`.setup-type[data-type="${type}"]`).click();
}

async function chooseTopic(page, topic) {
  await h.openSetup(page);
  await page.locator("#setup-topic").click();
  await page.locator(`[data-topic="${topic}"]`).click();
  await expect(page.locator("#topic-sheet")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(page.locator("#setup-sheet")).toBeHidden();
}

/** Sets up a game and starts it with the sheet's own Play. */
async function playGame(page, type) {
  await pickGame(page, type);
  await page.locator("#setup-play").click();
  await expect(page.locator("#setup-sheet")).toBeHidden();
  await h.finishCountdown(page);
}

async function openParty(page) {
  await pickGame(page, "party");
  await expect(page.locator("#setup-play")).toHaveText("Choose players");
  await page.locator("#setup-play").click();
  await expect(page.locator("#party-page")).toBeVisible();
}

/** The bank's questions with this answer set (the blank in a question changes its text on screen). */
async function onScreen(page) {
  const options = (await page.locator("#options .option").evaluateAll((all) => all.map((o) => o.dataset.answer))).sort().join("|");
  return bank.filter((q) => [...q.opts].sort().join("|") === options);
}

test("a topic limits the round to that part of the Bible, and is remembered", async ({ page }) => {
  await h.openApp(page);
  await expect(setup(page)).toHaveText("Classic · Medium · Whole Bible");
  await chooseTopic(page, "prophets");
  await page.reload();
  await h.waitForReady(page);
  await expect(setup(page)).toHaveText("Classic · Medium · Prophets");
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
  await playGame(page, "survival");
  await expect(page.locator("#difficulty-tag")).toHaveText("Easy");
  for (let i = 0; i < 12; i++) await h.answer(page, { correct: true });
  await expect(page.locator("#difficulty-tag")).toHaveText("Hard"); // 5 easy and 7 medium are done
  await expect(page.locator(".turn-chip")).toContainText("12 right");
  await expect(page.locator("#score-display")).toBeHidden(); // it's about the run, not points
  await expect(page.locator("#streak-hud")).toBeHidden();
  await h.answer(page, { correct: false });
  await h.expectSummary(page);
  await expect(page.locator(".summary-score")).toHaveAttribute("aria-label", "12 right in a row");
  await expect(page.locator(".summary-headline")).toContainText("New best run");
  await expect(page.locator(".summary-points")).toHaveText("Your longest run yet");
  await page.clock.runFor(16_000);

  // A shorter run (out of time on the first question) leaves the best alone.
  await page.locator("#restart-same").click();
  await h.finishCountdown(page);
  await page.clock.runFor(35_000);
  await h.expectSummary(page);
  await expect(page.locator(".summary-points")).toHaveText("Your best run: 12");
  await page.clock.runFor(16_000);
  await h.goHomeFromSummary(page);
  await h.openScores(page);
  await expect(page.locator(".stat-card", { hasText: "Best Survival run" })).toContainText("12");
  await expect(page.locator(".stat-card", { hasText: "Games played" })).toContainText("0"); // Classic only
});

test("Blitz gives 10 seconds a question and keeps its own best score", async ({ page }) => {
  await h.openApp(page);
  await playGame(page, "blitz");
  expect(Number(await page.locator("#timer-display").textContent())).toBeLessThanOrEqual(10);
  await page.clock.runFor(10_500);
  await expect(page.locator("#feedback")).toContainText("Time's up!");
  await page.clock.runFor(2000);
  for (let i = 1; i < 10; i++) await h.answer(page, { correct: true });
  await h.expectSummary(page);
  await expect(page.locator(".summary-eyebrow")).toHaveText("Blitz");
  await expect(page.locator(".summary-points")).toContainText("points · New best score!");
  await expect(page.locator(".summary-dots .pdot")).toHaveCount(10);
});

test("Party: players take turns on one device, and nobody's own progress changes", async ({ page }) => {
  await h.openApp(page);
  const before = await h.readProfile(page);
  await openParty(page);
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
    if (i >= 2) { // scores show from the second time around: best first, whoever's turn it is
      await expect(page.locator(".party-turn-scores li span")).toHaveText(["Sarah", before.name]);
      await expect(page.locator(".party-turn-scores .is-next span")).toHaveText(sarah ? "Sarah" : before.name);
    }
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
  await openParty(page);
  await page.locator("#party-guest-input").fill("Sarah");
  await page.locator(".party-add").click();
  await page.locator("#party-start").click();
  await page.locator("#party-end-btn").click();
  await page.locator("#quit-keep-btn").click();
  await expect(page.locator("#party-ready-btn")).toBeVisible();
  await page.locator("#party-end-btn").click();
  await page.locator("#quit-confirm-btn").click();
  await expect(page.locator("#start-btn")).toBeVisible();
  await expect(setup(page)).toHaveText("Party · Medium · Whole Bible");
  await playGame(page, "normal"); // and a normal round still works
});

test("Survival sets its own difficulty: a note replaces the choices, without moving the sheet", async ({ page }) => {
  await h.openApp(page);
  await h.openSetup(page);
  const height = async () => (await page.locator("#setup-sheet .sheet").boundingBox()).height;
  const before = await height();
  await page.locator('.setup-type[data-type="survival"]').click();
  await expect(page.locator("#setup-modes")).toBeHidden();
  await expect(page.locator("#setup-level-note")).toBeVisible();
  expect(Math.abs(await height() - before)).toBeLessThan(2);
  await page.keyboard.press("Escape");
  await expect(setup(page)).toHaveText("Survival · Whole Bible");
});

test("Back from the topic list returns to the setup sheet, then Home", async ({ page }) => {
  await h.openApp(page);
  await h.openSetup(page);
  await page.locator("#setup-topic").click();
  await expect(page.locator("#topic-sheet")).toBeVisible();
  await page.goBack();
  await expect(page.locator("#topic-sheet")).toBeHidden();
  await expect(page.locator("#setup-sheet")).toBeVisible();
  await page.locator("#setup-topic").click();
  await page.locator("#topic-sheet .page-back").click();
  await expect(page.locator("#setup-topic")).toBeFocused();
  await page.goBack();
  await expect(page.locator("#setup-sheet")).toBeHidden();
  await expect(page.locator("#start-btn")).toBeVisible();
});

test("the results have the same button, and Play from its sheet keeps the streak bonus", async ({ page }) => {
  await h.openApp(page);
  await h.startNormalGame(page);
  await h.playRound(page, { correctAnswers: 10 });
  await h.expectSummary(page);
  await page.clock.runFor(16_000);
  const button = page.locator("#summary-setup-btn");
  await expect(button).toHaveText("Classic · Medium · Whole Bible");
  await h.openSetup(page, button);
  await page.locator('.setup-type[data-type="blitz"]').click();
  await expect(page.locator("#setup-mode-detail")).toContainText("10 sec");
  await page.locator("#setup-play").click();
  await h.finishCountdown(page);
  await expect(page.locator("#streak-hud-count")).toContainText("10");
});

test("with Party set up, Play on Home goes to picking players", async ({ page }) => {
  await h.openApp(page);
  await pickGame(page, "party");
  await page.keyboard.press("Escape");
  await page.locator("#start-btn").click();
  await expect(page.locator("#party-page")).toBeVisible();
});

test("the topic list puts Old Testament topics down the left and New Testament down the right", async ({ page }) => {
  await h.openApp(page);
  await h.openSetup(page);
  await page.locator("#setup-topic").click();
  await expect(page.locator("#topic-sheet")).toBeVisible();
  // All measured in one go, so a sheet that's still sliding in can't shift some and not others.
  const box = await page.evaluate(async () => {
    await document.fonts.ready;
    return Object.fromEntries([...document.querySelectorAll("[data-topic]")].map((tile) => {
      const { left, right, top, bottom, width } = tile.getBoundingClientRect();
      return [tile.dataset.topic, { left, right, top, bottom, width }];
    }));
  });
  expect(box.nt.left).toBeGreaterThan(box.ot.right);
  const pairs = [["ot", "nt"], ["law", "gospels"], ["history", "acts"], ["wisdom", "paul"], ["prophets", "otherLetters"]];
  for (const [left, right] of pairs) { // the two columns line up row by row
    expect(Math.abs(box[left].left - box.ot.left), left).toBeLessThan(2);
    expect(Math.abs(box[right].left - box.nt.left), right).toBeLessThan(2);
    expect(Math.abs(box[left].top - box[right].top), left).toBeLessThan(2);
    expect(Math.abs(box[left].bottom - box[right].bottom), left).toBeLessThan(2);
  }
  expect(box.books.width).toBeGreaterThan(box.ot.width * 1.9);
});

test("a Party guest can be renamed, given another picture, and removed", async ({ page }) => {
  await h.openApp(page);
  await openParty(page);
  const add = async (name) => {
    await page.locator("#party-guest-input").fill(name);
    await page.locator(".party-add").click();
  };
  const guests = page.locator(".party-tile", { has: page.locator("[data-edit-guest]") });
  await add("Sarha");
  await add("Ben");
  await expect(page.locator("[data-edit-guest]")).toHaveCount(2); // guests only, not the saved player
  await expect(page.locator(".party-person")).toHaveCount(3);
  const sizes = await page.locator(".party-person").evaluateAll((all) => all.map((one) => `${one.offsetWidth}x${one.offsetHeight}`));
  expect(new Set(sizes).size).toBe(1); // guests and saved players look the same

  await page.getByRole("button", { name: "Edit Sarha" }).click();
  const name = page.locator("#guest-name-input");
  await expect(name).toHaveValue("Sarha");
  await name.fill("ben");
  await page.locator("#guest-save-btn").click();
  await expect(page.locator("#guest-name-error")).toContainText("already on the list");
  await name.fill("Sarah");
  await page.locator('#guest-avatar-options [data-avatar-id="image-lion"]').click();
  await expect(page.locator("#guest-avatar-options [aria-checked=true]")).toHaveAttribute("data-avatar-id", "image-lion");
  await page.locator("#guest-save-btn").click();
  await expect(page.locator("#guest-sheet")).toBeHidden();
  await expect(guests.first()).toContainText("Sarah");
  await expect(guests.first().locator("img")).toHaveAttribute("src", /lion/);
  await expect(guests.first().locator(".party-person")).toHaveAttribute("aria-pressed", "true"); // still playing

  // Closing without Save changes nothing, and Back closes only the sheet.
  await page.getByRole("button", { name: "Edit Sarah" }).click();
  await name.fill("Nobody");
  await page.goBack();
  await expect(page.locator("#guest-sheet")).toBeHidden();
  await expect(guests.first()).toContainText("Sarah");

  // The old spelling is free again, and removing a guest keeps a name that's being typed.
  await add("Sarha");
  await expect(guests).toHaveCount(3);
  await page.locator("#party-guest-input").fill("Mia");
  await page.getByRole("button", { name: "Edit Sarha" }).click();
  await page.locator("#guest-remove-btn").click();
  await expect(page.locator("#guest-sheet")).toBeHidden();
  await page.getByRole("button", { name: "Edit Ben" }).click();
  await page.locator("#guest-remove-btn").click();
  await expect(page.locator("#guest-sheet")).toBeHidden();
  await expect(guests).toHaveCount(1);
  await expect(page.locator("#party-guest-input")).toHaveValue("Mia");

  await page.locator("#party-start").click();
  await page.locator("#party-ready-btn").click();
  await h.answer(page, { correct: true });
  await expect(page.locator("#party-turn-name")).toHaveText("Sarah");
  await expect(page.locator("#party-turn-card img")).toHaveAttribute("src", /lion/);
});

test("a Party stops at 6 guests, and Start party stays in view with a full list", async ({ page }) => {
  await h.openApp(page);
  await openParty(page);
  await page.locator(".party-person").first().click(); // the saved player sits this one out
  for (const name of ["Ann", "Ben", "Cal", "Dee", "Eve", "Fay"]) {
    await page.locator("#party-guest-input").fill(name);
    await page.locator(".party-add").click();
  }
  const input = page.locator("#party-guest-input");
  await expect(input).toHaveAttribute("placeholder", "6 players picked");
  await expect(page.locator(".party-person").first()).toBeDisabled();
  await expect(page.locator("#party-message")).toHaveText("6 picked. Untick someone to swap players.");
  await page.locator(".party-person", { hasText: "Fay" }).click(); // unticking one makes room for a player, not a 7th guest
  await expect(page.locator(".party-person").first()).toBeEnabled();
  await expect(input).toBeDisabled();
  await expect(input).toHaveAttribute("placeholder", "6 guests at most");
  await expect(page.locator("#party-message")).toBeEmpty();
  await page.locator("#party-content").evaluate((node) => { node.scrollTop = 0; });
  await expect(page.locator("#party-start")).toBeInViewport({ ratio: 1 });
});

test("only guests can play: untick yourself to free the sixth place", async ({ page }) => {
  await h.openApp(page);
  await openParty(page);
  const add = async (name) => {
    await page.locator("#party-guest-input").fill(name);
    await page.locator(".party-add").click();
  };
  for (const name of ["Ann", "Ben", "Cal", "Dee", "Eve"]) await add(name);
  await expect(page.locator("#party-message")).toHaveText("6 picked. Untick someone to add more.");
  await page.locator(".party-person").first().click();
  await expect(page.locator("#party-message")).toBeEmpty();
  await add("Fay");
  await expect(page.locator(".party-person.is-on")).toHaveCount(6);
  await expect(page.locator(".party-person").first()).toHaveAttribute("aria-pressed", "false");
});

test("guests can be added one after another without tapping the name box again", async ({ page }) => {
  await h.openApp(page);
  await openParty(page);
  const input = page.locator("#party-guest-input");
  await input.tap().catch(() => input.click()); // desktop has no touch
  // Losing focus, even for a moment, closes a phone's keyboard.
  await input.evaluate((node) => { window.blurs = 0; node.addEventListener("blur", () => { window.blurs += 1; }); });
  for (const name of ["Ann", "Ben", "Cal", "Dee"]) {
    await page.keyboard.type(name);
    if (name === "Ben") await page.keyboard.press("Enter");
    else await page.locator(".party-add").click();
    await expect(input).toBeFocused();
    await expect(input).toHaveValue("");
    await expect(input).toBeInViewport({ ratio: 1 });
  }
  await page.keyboard.type("ann"); // a mistake keeps the text, to fix it
  await page.keyboard.press("Enter");
  await expect(page.locator("#party-message")).toHaveText("ann is already on the list.");
  await expect(input).toHaveValue("ann");
  expect(await page.evaluate(() => window.blurs)).toBe(0);
  await input.fill("Eve");
  await page.keyboard.press("Enter");
  await expect(page.locator("#party-message")).toHaveText("6 picked. Untick someone to add more.");
  await expect(input).not.toBeFocused(); // nobody else fits, so the keyboard closes

  // Each guest gets a different animal.
  const pictures = await page.locator(".party-tile:has([data-edit-guest]) img").evaluateAll((all) => all.map((one) => one.getAttribute("src")));
  expect(pictures).toHaveLength(5);
  expect(new Set(pictures).size).toBe(5);
});

/** Holds (touch) or grabs (mouse) one player's tile and drops it on another's. */
async function dragPlayer(page, isMobile, name, onto) {
  const tile = (who) => page.locator(".party-tile", { hasText: who });
  const center = async (who) => { const box = await tile(who).boundingBox(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; };
  const from = await center(name);
  const to = await center(onto);
  const at = (t) => ({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
  if (isMobile) {
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, point) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: point ? [point] : [] });
    await touch("touchStart", from);
    await page.clock.runFor(350);
    await expect(tile(name)).toHaveClass(/is-dragging/);
    for (const t of [0.3, 0.6, 1]) { await touch("touchMove", at(t)); await page.clock.runFor(50); }
    await touch("touchEnd");
  } else {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (const t of [0.3, 0.6, 1]) { await page.mouse.move(at(t).x, at(t).y); await page.clock.runFor(50); }
    await page.mouse.up();
  }
  await expect(tile(name)).not.toHaveClass(/is-dragging/);
  await page.clock.runFor(300);
}

test("Party players can be dragged into the order they'll play in", async ({ page, isMobile }) => {
  await h.openApp(page);
  const { name: owner } = await h.readProfile(page);
  await openParty(page);
  for (const name of ["Ann", "Ben", "Cal"]) {
    await page.locator("#party-guest-input").fill(name);
    await page.locator(".party-add").click();
  }
  const names = page.locator(".party-people .party-name");
  await expect(names).toHaveText([owner, "Ann", "Ben", "Cal"]);
  await expect(page.locator(".party-check")).toHaveText(["1", "2", "3", "4"]);

  await dragPlayer(page, isMobile, "Cal", owner); // last to first, across rows on a phone
  await expect(names).toHaveText(["Cal", owner, "Ann", "Ben"]);
  await expect(page.locator(".party-person.is-on")).toHaveCount(4); // dropping isn't a tap
  await dragPlayer(page, isMobile, owner, "Ben"); // and the other way
  await expect(names).toHaveText(["Cal", "Ann", "Ben", owner]);

  await page.locator(".party-person", { hasText: "Ann" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(names).toHaveText(["Cal", "Ben", "Ann", owner]);
  await expect(page.locator(".party-person", { hasText: "Ann" })).toBeFocused();

  // Tapping still picks; someone sitting out has no number. New guests join the end.
  await page.locator(".party-person", { hasText: "Ben" }).click();
  await expect(page.locator(".party-check")).toHaveText(["1", "", "2", "3"]);
  await page.locator("#party-guest-input").fill("Dee");
  await page.locator(".party-add").click();
  await expect(names).toHaveText(["Cal", "Ben", "Ann", owner, "Dee"]);

  await page.locator("#party-start").click();
  for (const name of ["Cal", "Ann", owner, "Dee"]) {
    await expect(page.locator("#party-turn-name")).toHaveText(name);
    await page.locator("#party-ready-btn").click();
    await h.answer(page, { correct: true });
  }
});

test("swiping over the Party players scrolls instead of moving them", async ({ page, isMobile }) => {
  test.skip(!isMobile, "touch only");
  await page.setViewportSize({ width: 360, height: 520 });
  await h.openApp(page);
  await openParty(page);
  for (const name of ["Ann", "Ben", "Cal"]) {
    await page.locator("#party-guest-input").fill(name);
    await page.locator(".party-add").click();
  }
  const content = page.locator("#party-content");
  await content.evaluate((node) => { node.scrollTop = 0; });
  const order = await page.locator(".party-people .party-name").allTextContents();
  const box = await page.locator(".party-tile").first().boundingBox();
  const cdp = await page.context().newCDPSession(page);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let i = 1; i <= 8; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - i * 15 }] });
  await page.clock.runFor(400);
  await expect(page.locator(".is-dragging")).toHaveCount(0);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect.poll(() => content.evaluate((node) => node.scrollTop)).toBeGreaterThan(20);
  await expect(page.locator(".party-people .party-name")).toHaveText(order);
});
