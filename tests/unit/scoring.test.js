import assert from "node:assert/strict";
import { test } from "node:test";
import { calculatePoints, getLevel, getLevelProgress, getNextStreakBonusLabel, getStreakBonus, timerLook } from "../../src/lib/scoring.js";

test("streak bonus starts at 3 and caps at 10", () => {
  assert.equal(getStreakBonus(0), 0);
  assert.equal(getStreakBonus(2), 0);
  assert.equal(getStreakBonus(3), 25);
  assert.equal(getStreakBonus(10), 260);
  assert.equal(getStreakBonus(25), 260);
});

test("next streak bonus label", () => {
  assert.equal(getNextStreakBonusLabel(0), "Next bonus at 3");
  assert.equal(getNextStreakBonusLabel(2), "Next: +25 at 3");
  assert.equal(getNextStreakBonusLabel(10), "Cap reached at 10");
});

test("speed bonus is capped at the base points", () => {
  const instant = calculatePoints({ mode: "medium", secondsLeft: 20 });
  assert.deepEqual(instant, { base: 100, dailyBonus: 0, speedBonus: 100, streakBonus: 0, total: 200 });
  const late = calculatePoints({ mode: "medium", secondsLeft: 0 });
  assert.equal(late.speedBonus, 4); // 0.75s grace
});

test("daily bonus and streak bonus are added", () => {
  const points = calculatePoints({ mode: "easy", secondsLeft: 0, dailyBonusActive: true, streak: 5 });
  assert.equal(points.dailyBonus, 3); // 5% of 50, rounded
  assert.equal(points.streakBonus, 80);
});

test("levels follow the thresholds", () => {
  assert.equal(getLevel(0), 1);
  assert.equal(getLevel(24), 1);
  assert.equal(getLevel(25), 2);
  assert.equal(getLevel(1640), 12);
  assert.equal(getLevel(2069), 12);
  assert.equal(getLevel(2070), 13);
  assert.equal(getLevel(6760), 20);
  assert.equal(getLevel(99999), 20);
  assert.equal(getLevelProgress(1640).remaining, 430); // Level 12 is no longer the top
  assert.ok(getLevelProgress(6760).isMaxLevel);
});

test("level progress", () => {
  assert.deepEqual(getLevelProgress(35), { level: 2, percent: (10 / 35) * 100, remaining: 25, isMaxLevel: false });
  assert.equal(getLevelProgress(6759).isMaxLevel, false);
});

test("the timer's colors go by the share of time left", () => {
  assert.deepEqual(timerLook(1), { color: "green", bar: "" });
  assert.equal(timerLook(8 / 14).color, "green"); // Super Hard with 8 seconds left isn't running low
  assert.deepEqual(timerLook(0.35), { color: "yellow", bar: "warning" });
  assert.deepEqual(timerLook(0.18), { color: "red", bar: "danger" });
  assert.equal(timerLook(0).color, "red");
});
