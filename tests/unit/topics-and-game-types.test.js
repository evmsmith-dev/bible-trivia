import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SURVIVAL, TOPICS } from "../../src/config.js";
import { partyQuestions, partyStandings, survivalQuestions } from "../../src/lib/game-types.js";
import { calculatePoints } from "../../src/lib/scoring.js";
import { selectQuestionsForMode } from "../../src/lib/selection.js";
import { BIBLE_BOOKS, bookOf, matchesTopic, normalizeTopic, questionsForTopic } from "../../src/lib/topics.js";

const bank = JSON.parse(readFileSync(new URL("../../data/questions.json", import.meta.url), "utf8"));
const count = (list, difficulty) => list.filter((q) => q.difficulty === difficulty).length;

test("bookOf reads the first book in a reference", () => {
  assert.equal(bookOf("Genesis 2:7"), "Genesis");
  assert.equal(bookOf("1 Corinthians 13:4-7"), "1 Corinthians");
  assert.equal(bookOf("Psalm 23:1; John 10:11"), "Psalms");
  assert.equal(bookOf("Song of Songs 2:1"), "Song of Solomon");
  assert.equal(bookOf("Lamentations"), "Lamentations");
  for (const ref of ["", null, "Qumran Caves", "General Knowledge"]) assert.equal(bookOf(ref), null);
});

test("topics match by book, category or tag, and unknown topics mean the whole Bible", () => {
  assert.ok(matchesTopic({ ref: "Malachi 3:10" }, "prophets"));
  assert.ok(!matchesTopic({ ref: "Matthew 1:1" }, "prophets"));
  assert.ok(matchesTopic({ ref: "", tags: ["books"] }, "books"));
  assert.ok(!matchesTopic({ ref: "" }, "gospels"));
  assert.equal(normalizeTopic("toString"), "all");
  assert.equal(questionsForTopic(bank, "nonsense").length, bank.length);
});

test("every topic has plenty of questions at each difficulty and fills a round in every mode", () => {
  for (const key of Object.keys(TOPICS)) {
    const pool = questionsForTopic(bank, key);
    for (const difficulty of ["easy", "medium", "hard"]) {
      assert.ok(count(pool, difficulty) >= 25, `${key} / ${difficulty} has ${count(pool, difficulty)}`);
    }
    for (const mode of ["easy", "medium", "hard", "superHard"]) {
      const round = selectQuestionsForMode(pool, mode);
      assert.equal(new Set(round.map((q) => q.id)).size, 10, `${key} / ${mode}`);
      assert.ok(round.every((q) => matchesTopic(q, key)));
    }
  }
});

test("Survival gets harder, uses every question once and doesn't repeat an answer back to back", () => {
  const order = survivalQuestions(questionsForTopic(bank, "gospels"));
  const { easyCount, mediumCount } = SURVIVAL;
  assert.ok(order.slice(0, easyCount).every((q) => q.difficulty === "easy"));
  assert.ok(order.slice(easyCount, easyCount + mediumCount).every((q) => q.difficulty === "medium"));
  assert.equal(order[easyCount + mediumCount].difficulty, "hard");
  assert.equal(new Set(order.map((q) => q.id)).size, questionsForTopic(bank, "gospels").length);
  for (let i = 1; i < 30; i++) assert.notEqual(order[i].opts[order[i].ans], order[i - 1].opts[order[i - 1].ans]);
});

test("Party deals everyone the same number of questions, without repeats, at a fair difficulty", () => {
  for (const [players, each] of [[2, 3], [3, 5], [6, 10]]) {
    const questions = partyQuestions(bank, "medium", players, each);
    assert.equal(questions.length, players * each);
    assert.equal(new Set(questions.map((q) => q.id)).size, players * each);
    let mixed = 0; // turns where players got different difficulties
    for (let i = 0; i < questions.length; i += players) {
      if (new Set(questions.slice(i, i + players).map((q) => q.difficulty)).size > 1) mixed += 1;
    }
    assert.ok(mixed <= 1, `${mixed} mixed turns`);
  }
});

test("Party standings: points, then right answers, and ties share a place", () => {
  const places = partyStandings([
    { name: "A", score: 100, correct: 1 }, { name: "B", score: 300, correct: 2 }, { name: "C", score: 300, correct: 2 },
  ]).map(({ name, place }) => `${name}${place}`);
  assert.deepEqual(places, ["B1", "C1", "A3"]);
});

test("the speed bonus is measured against the round's own time limit", () => {
  assert.equal(calculatePoints({ mode: "medium", secondsLeft: 10, seconds: 10 }).speedBonus, 100);
  assert.ok(calculatePoints({ mode: "medium", secondsLeft: 10 }).speedBonus < 60);
});

test("questions about the order of the books have one answer and say which Bible they mean", () => {
  // Same place in every tradition's Bible; elsewhere Protestant, Catholic, Orthodox and Hebrew orders can differ.
  const sameEverywhere = new Set(["Genesis", "Exodus", "Leviticus", "Numbers", "Deuteronomy", "Joshua", "Judges", "Matthew", "Mark", "Luke", "John"]);
  let checked = 0;
  for (const { id, q, opts, ans } of bank) {
    const asksOrder = /\bwhich book (comes|follows|is|sits)\b/i.test(q) && /\b(after|before|follows|between)\b/i.test(q);
    if (!asksOrder || !opts.every((option) => BIBLE_BOOKS.includes(option))) continue;
    if (/four Gospels/.test(q)) continue; // Acts, everywhere
    checked += 1;
    const answer = BIBLE_BOOKS.indexOf(opts[ans]);
    const next = /right (after|before) (.+?)(?: in the Bible)?\?$/.exec(q);
    const between = /between (.+) and (.+)\?$/.exec(q);
    assert.ok(next || between, `id ${id}: say "right after" or "right before", or other answers are true too`);
    const named = (next ? [next[2]] : between.slice(1)).map((book) => BIBLE_BOOKS.indexOf(book));
    if (next) assert.equal(answer, named[0] + (next[1] === "after" ? 1 : -1), `id ${id}: wrong answer`);
    else assert.deepEqual(named, [answer - 1, answer + 1], `id ${id}: wrong answer`);
    if (!sameEverywhere.has(opts[ans]) || !sameEverywhere.has(BIBLE_BOOKS[named[0]])) {
      assert.match(q, /Protestant Bible/, `id ${id}: say whose order it is`);
    }
  }
  assert.ok(checked >= 25, `only ${checked} found`);
});
