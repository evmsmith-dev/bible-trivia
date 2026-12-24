// Question order for Survival and Party. Pure functions; `random` can be seeded in tests.
import { SURVIVAL } from "../config.js";
import { answerKey, selectQuestionsForMode } from "./selection.js";
import { shuffleInPlace } from "./utils.js";

/**
 * Survival: every question in the pool, easy ones first, then medium, then hard. Questions the
 * player hasn't seen for longest come first within each difficulty, and two in a row don't
 * share an answer when that can be avoided. When the hard ones run out, the leftovers follow.
 */
export function survivalQuestions(pool, random = Math.random, recentIds = []) {
  const recency = new Map(recentIds.map((id, index) => [id, index]));
  const rank = (question) => recency.get(question.id) ?? -1;
  const lists = { easy: [], medium: [], hard: [] };
  pool.forEach((question) => lists[question.difficulty]?.push(question));
  for (const list of Object.values(lists)) shuffleInPlace(list, random).sort((a, b) => rank(a) - rank(b));
  const order = [
    ...lists.easy.splice(0, SURVIVAL.easyCount),
    ...lists.medium.splice(0, SURVIVAL.mediumCount),
    ...lists.hard, ...lists.medium, ...lists.easy,
  ];
  for (let i = 1; i < order.length; i++) {
    if (answerKey(order[i]) !== answerKey(order[i - 1])) continue;
    const swap = order.findIndex((q, j) => j > i && q.difficulty === order[i].difficulty && answerKey(q) !== answerKey(order[i]));
    if (swap > 0) [order[i], order[swap]] = [order[swap], order[i]];
  }
  return order;
}

/**
 * Party: `perPlayer` questions for each of `players` people, who take turns. Questions are dealt
 * so that everyone gets the same difficulty in each turn (as far as the pool allows).
 */
export function partyQuestions(pool, mode, players, perPlayer, random = Math.random, recentIds = []) {
  const picked = selectQuestionsForMode(pool, mode, random, players * perPlayer, recentIds);
  const order = ["easy", "medium", "hard"];
  picked.sort((a, b) => order.indexOf(a.difficulty) - order.indexOf(b.difficulty));
  const turns = [];
  for (let i = 0; i + players <= picked.length; i += players) turns.push(shuffleInPlace(picked.slice(i, i + players), random));
  return shuffleInPlace(turns, random).flat();
}

/** Party standings, best first: more points, then more right. Equal on both share a place. */
export function partyStandings(players) {
  const sorted = [...players].sort((a, b) => b.score - a.score || b.correct - a.correct);
  return sorted.map((player) => ({
    ...player,
    place: 1 + sorted.findIndex((other) => other.score === player.score && other.correct === player.correct),
  }));
}
