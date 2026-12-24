// The game loop: countdown → questions (timer, answers, scoring) → review → summary.
// Every kind of round shares it: normal (Classic), Survival (until the first miss), Blitz (10
// seconds a question), Party (players take turns on one device; nothing is saved), the Daily
// Challenge, and Practice (questions the player got wrong, with no timer, points, streak or
// levels, and a Next button instead of auto-advance).
import { playSound } from "./ui/sound.js";
import { countUp, replayEntrance } from "./ui/motion.js";
import { optionContent } from "./ui/option.js";
import { categoryIcon, icon, modeDot, rankBadge } from "./ui/icons.js";
import {
  BLITZ, CATEGORIES, DAILY, DIFFICULTY_LABELS, GAME_MODE_BLITZ, GAME_MODE_DAILY, GAME_MODE_NORMAL, GAME_MODE_PARTY, GAME_MODE_PRACTICE,
  GAME_MODE_SURVIVAL, EXPLORER, INCORRECT_MESSAGES, MODES, PRACTICE, QUESTIONS_PER_GAME, TIMING, TOPICS,
} from "./config.js";
import { buildDailyShareText } from "./lib/share.js";
import { getTopScores, normalizeMode, trimHighScores } from "./lib/records.js";
import { calculatePoints, getStreakBonus, summaryHeadline } from "./lib/scoring.js";
import { rememberQuestion, selectQuestionsForMode } from "./lib/selection.js";
import { partyQuestions, partyStandings, survivalQuestions } from "./lib/game-types.js";
import { pickPracticeRound, recordMiss, recordRight } from "./lib/practice.js";
import { splitBlank } from "./lib/blank.js";
import { bibleGatewayUrl, escapeHtml, getLocalDateKey, hasScriptureReference, pickRandom, shuffled } from "./lib/utils.js";
import { state } from "./state.js";
import { save, saveProfile, saveRecentQuestionIds, writePractice } from "./storage/store.js";
import { byId, replayAnimation, setVisible, showScreen } from "./ui/dom.js";
import { celebrateDailyCompletion, celebrateHighScore, celebrateLevel, fireConfetti } from "./ui/celebrate.js";
import { anyOverlayOpen, closeOverlay, ensureBackGuard, openOverlay, setScreenBackHandler } from "./ui/overlay.js";
import { isDailyBonusActive, prepareDailyChallenge, recordDailyResult, renderDailyCard } from "./features/daily.js";
import { avatarHtml, getPlayerLevel, renderPlayerCards } from "./features/player.js";
import { checkNewBadges, newBadgesHtml } from "./features/badges.js";
import { openStats } from "./features/stats.js";
import { openParty, topicQuestions, wireSummarySetup } from "./features/round-setup.js";
import { CLEAR_PRACTICE_CONFIRM, clearPractice, isPracticeOn, practiceCount, renderPracticeCard } from "./features/practice.js";
import { askConfirm } from "./ui/confirm.js";
import { showUpdateBannerIfReady } from "./ui/update-banner.js";
import { maybeShowBackupReminder } from "./features/backup.js";
import { vibrate, VIBRATION } from "./ui/haptics.js";

const el = {};
let timerHandle = null;
let advanceHandle = null;
let unlockHandle = null; // the short wait before answers can be tapped
let secondsLeft = 0;
let answerLocked = true;
let pendingCelebrations = null;

/** The scoring rules in use. Survival's follow each question, since it gets harder as it goes. */
const activeMode = () => {
  const { game } = state;
  if (game.mode === GAME_MODE_DAILY) return DAILY.difficultyMode;
  if (isSurvival()) return normalizeMode(game.questions[Math.min(game.index, game.questions.length - 1)]?.difficulty);
  return normalizeMode(state.difficultyMode);
};
const isSurvival = () => state.game.mode === GAME_MODE_SURVIVAL;
const isBlitz = () => state.game.mode === GAME_MODE_BLITZ;
const isParty = () => state.game.mode === GAME_MODE_PARTY;
const roundSeconds = () => (isBlitz() ? BLITZ.seconds : MODES[activeMode()].seconds);
/** Party: whose turn it is. */
const partyPlayer = () => state.game.party.players[state.game.index % state.game.party.players.length];
const isPractice = () => state.game.mode === GAME_MODE_PRACTICE;
// What a review entry records when the timer ran out before an answer was picked.
const TIMED_OUT_ANSWER = "No answer selected (timed out)";

/** A green check or red cross in a circle: one answered question in the progress dots and on the summary. */
const resultDot = (isCorrect) => `<span class="pdot ${isCorrect ? "done" : "missed"}">${icon(isCorrect ? "check" : "x")}</span>`;
const roundLength = () => state.game.questions.length || QUESTIONS_PER_GAME;

// ---------- streak HUD ----------

/** The streak chip in the top bar: hidden until 2 in a row, then a flame with "3 · +25" (its bonus). */
function updateStreakHud({ animate = false } = {}) {
  const streak = state.bonusStreak;
  const bonus = getStreakBonus(streak);
  const showing = streak >= 2;
  el.streakCount.innerHTML = showing ? `${icon("flame")} ${streak}${bonus ? ` · +${bonus}` : ""}` : "";
  el.streakCount.setAttribute("aria-label", showing ? `${streak} right in a row${bonus ? `, +${bonus} bonus points` : ""}` : "");
  el.streakHud.classList.toggle("is-showing", showing);
  if (animate && showing) replayAnimation(el.streakHud, "bump");
}

function resetBonusStreak() {
  state.bonusStreak = 0;
  updateStreakHud();
}

// ---------- starting a round ----------

/** 3-2-1 before a round. A tap anywhere on the countdown starts the round straight away. */
/** The 3-2-1 before a round. `detail` is an extra line under the title (the Daily Challenge's goal). */
function runCountdown(onDone, { detail = "" } = {}) {
  let count = TIMING.countdownSeconds;
  byId("countdown-detail").textContent = detail;
  let finished = false;
  el.countdownNumber.textContent = count;
  setVisible(el.countdownOverlay, true, "flex");
  playSound("tick");
  const finish = () => {
    if (finished) return;
    finished = true;
    clearInterval(interval);
    el.countdownOverlay.onclick = null;
    setVisible(el.countdownOverlay, false);
    playSound("go");
    vibrate(VIBRATION.go);
    onDone();
  };
  el.countdownOverlay.onclick = finish;
  const interval = setInterval(() => {
    count -= 1;
    if (count > 0) {
      playSound("tick");
      el.countdownNumber.textContent = count;
      el.countdownNumber.style.animation = "none";
      void el.countdownNumber.offsetWidth; // restart the pop-in animation
      el.countdownNumber.style.animation = "";
      return;
    }
    finish();
  }, 1000);
}

function showQuestionLayout(visible) {
  el.header.style.display = visible ? "" : "none";
  // The panel around the tags and question (an empty box on its own) goes with them.
  document.querySelector("#question-container .question-card").style.display = visible ? "" : "none";
  setVisible(el.question, visible);
  setVisible(el.questionMeta, visible, "flex");
  setVisible(el.options, visible, "grid");
  setVisible(el.feedback, visible);
}

function beginRound({ mode, questions, dailyRecord = null, attemptNumber = 1, party = null }) {
  Object.assign(state.game, {
    mode,
    dailyRecord,
    attemptNumber,
    party,
    questions,
    index: 0,
    correct: 0,
    score: 0,
    streak: 0,
    maxStreak: 0,
    review: [],
    startLevel: getPlayerLevel(),
    active: true,
    topic: mode === GAME_MODE_DAILY || mode === GAME_MODE_PRACTICE ? "all" : state.topic, // it can change before "Play again"
  });
  setVisible(el.summary, false);
  setVisible(el.review, false);
  clearPause();
  // Practice hides the timer, points and streak (see styles.css) and says so on End Round.
  byId("question-container").classList.toggle("is-practice", mode === GAME_MODE_PRACTICE);
  // Survival is about the run, not points, so it hides the score and the streak bonus.
  byId("question-container").classList.toggle("is-survival", mode === GAME_MODE_SURVIVAL);
  byId("quit-text").textContent = mode === GAME_MODE_PRACTICE
    ? "Questions you've already got right stay off your practice list."
    : mode === GAME_MODE_PARTY
      ? "The party will end for everyone, without a winner."
      : "This round won't be saved. The timer is stopped while you decide.";
  showQuestionLayout(true);
  updateStreakHud();
  showQuestion();
}

/** Starts what the button above Play says: Classic, Survival or Blitz, on the chosen topic.
 *  `keepStreak` is true for "Play again" from the summary. */
export function startNormalGame({ keepStreak = false } = {}) {
  if (state.celebrationActive || !state.questions.length) return;
  if (state.gameType === GAME_MODE_PARTY) {
    openParty(); // pick the players first; it starts the game
    return;
  }
  if (!keepStreak) resetBonusStreak();
  showScreen("game");
  const mode = state.gameType;
  const about = state.topic === "all" ? "" : TOPICS[state.topic].label;
  const goal = mode === GAME_MODE_SURVIVAL ? "Survival: one miss ends it" : mode === GAME_MODE_BLITZ ? `Blitz: ${BLITZ.seconds} seconds each` : "";
  runCountdown(() => beginRound({
    mode,
    questions: mode === GAME_MODE_SURVIVAL
      ? survivalQuestions(topicQuestions(), Math.random, state.recentQuestionIds)
      : selectQuestionsForMode(topicQuestions(), normalizeMode(state.difficultyMode), Math.random, QUESTIONS_PER_GAME, state.recentQuestionIds),
  }), { detail: [goal, about].filter(Boolean).join(" · ") });
}

/** Party: `players` ({ name, avatar }) take turns, `perPlayer` questions each. Each turn starts
 *  when that player taps "I'm ready", so there's no countdown. */
export function startPartyGame({ players, perPlayer }) {
  if (state.celebrationActive || !state.questions.length) return;
  resetBonusStreak();
  showScreen("game");
  beginRound({
    mode: GAME_MODE_PARTY,
    questions: partyQuestions(topicQuestions(), normalizeMode(state.difficultyMode), players.length, perPlayer, Math.random, state.recentQuestionIds),
    party: { perPlayer, players: players.map(({ name, avatar }) => ({ name, avatar, score: 0, correct: 0 })), ready: false },
  });
}

export function startDailyGame() {
  if (state.celebrationActive) return;
  resetBonusStreak();
  showScreen("game");
  runCountdown(async () => {
    try {
      const { record, questions, attemptNumber } = await prepareDailyChallenge();
      beginRound({ mode: GAME_MODE_DAILY, questions, dailyRecord: record, attemptNumber });
    } catch (error) {
      alert(/already been completed/i.test(error.message)
        ? "Today's Daily Challenge is already completed. Come back tomorrow."
        : "Could not load today's challenge. Please try again.");
      goHome();
    }
  }, { detail: `Daily Challenge · get ${Math.ceil((DAILY.successPercent / 100) * QUESTIONS_PER_GAME)} of ${QUESTIONS_PER_GAME} right` });
}

/** Practice: the questions this player most recently got wrong (up to 10). Nothing is timed,
 *  so it starts straight away, without the 3-2-1 countdown. */
export function startPracticeGame() {
  if (state.celebrationActive) return;
  const questions = pickPracticeRound(state.practice, state.questionsById);
  if (!questions.length) return;
  resetBonusStreak();
  showScreen("game");
  practiceStartSize = questions.length;
  beginRound({ mode: GAME_MODE_PRACTICE, questions });
}

let practiceStartSize = 0; // the list's size when the round started (for 🧹 Clean Slate)

// ---------- questions ----------

function renderProgress() {
  const { game } = state;
  const total = roundLength();
  const prefix = game.mode === GAME_MODE_DAILY ? "Daily | " : isPractice() ? "Practice | " : "";
  if (isSurvival() || isParty()) {
    // Neither has a row of dots: a Survival run has no set length, and a party's would be long.
    const player = isParty() ? partyPlayer() : null;
    const turn = isParty() ? Math.floor(game.index / game.party.players.length) + 1 : 0;
    el.progress.textContent = player
      ? `${player.name} | Question ${turn} of ${game.party.perPlayer} | Score: ${player.score}`
      : `Survival | Question ${game.index + 1} | Correct: ${game.correct}`;
    el.scoreDisplay.innerHTML = `${icon("star")} ${(player || game).score.toLocaleString()}`;
    el.progressDots.innerHTML = player
      ? `<span class="turn-chip"><span class="turn-avatar" aria-hidden="true">${avatarHtml(player.avatar)}</span><strong>${escapeHtml(player.name)}</strong> ${turn} of ${game.party.perPlayer}</span>`
      : `<span class="turn-chip">${icon("flame")}<strong>${game.correct}</strong> right${state.playerStats.bestSurvival ? ` · Best ${state.playerStats.bestSurvival}` : ""}</span>`;
    setVisible(el.dailyTag, false);
    setVisible(el.practiceTag, false);
    return;
  }
  el.progress.textContent = `${prefix}Question ${Math.min(game.index + 1, total)} of ${total} | Correct: ${game.correct} | Score: ${game.score}`;
  el.scoreDisplay.innerHTML = `${icon("star")} ${game.score.toLocaleString()}`;
  setVisible(el.dailyTag, game.mode === GAME_MODE_DAILY, "inline-flex");
  setVisible(el.practiceTag, isPractice(), "inline-flex");
  // Answered questions show a green check (right) or a red cross (wrong or timed out) as soon
  // as they're answered; the current one is a blue ring.
  el.progressDots.innerHTML = Array.from({ length: total }, (_, i) => {
    const answered = game.review[i];
    if (answered) return resultDot(answered.isCorrect);
    return `<span class="pdot ${i === game.index ? "current" : "pending"}"></span>`;
  }).join("");
  const wrong = game.review.filter((entry) => !entry.isCorrect).length;
  el.progressDots.setAttribute("aria-label", `Question ${Math.min(game.index + 1, total)} of ${total}: ${game.correct} correct, ${wrong} wrong`);
}

/** Shows the question; a fill-in-the-blank question gets a drawn blank that the answer fills later. */
function renderQuestionText(text) {
  const parts = splitBlank(text);
  if (!parts) {
    el.question.textContent = text;
    return;
  }
  const blank = document.createElement("span");
  blank.className = "blank";
  blank.innerHTML = '<span class="visually-hidden">blank</span>';
  el.question.replaceChildren(parts[0], blank, parts[1]);
}

/** Puts the right answer into the blank once the question is answered. */
function fillQuestionBlank(answer) {
  const blank = el.question.querySelector(".blank");
  if (!blank) return;
  blank.textContent = answer;
  blank.classList.add("is-filled");
  fitQuestion(); // a long answer can add a line
}

/**
 * Long questions can push the answers off the bottom of a small phone. If the screen would
 * scroll, the question text steps down in size until everything fits (to no less than 60%).
 */
function fitQuestion() {
  // No transitions while measuring, so each new size and the panel's padding apply at once
  // (with "reduce motion" on, every element gets a tiny transition that would hide the change).
  const container = byId("question-container");
  container.classList.add("is-fitting");
  sizeQuestion(container);
  void container.offsetHeight; // settle the final sizes before transitions come back
  container.classList.remove("is-fitting");
}

function sizeQuestion(container) {
  el.question.style.fontSize = "";
  const root = document.documentElement;
  // The window's real height, as measured in index.html (--app-vh is 1% of it). Some Android
  // browsers report a taller screen than the app really gets, so this is what has to fit.
  const measured = parseFloat(root.style.getPropertyValue("--app-vh")) * 100;
  const height = Number.isFinite(measured) && measured > 0 ? Math.min(measured, window.innerHeight) : window.innerHeight;
  // Measured from the page's layout box, not its scroll height: a screen still sliding in
  // (e.g. a Practice round, which has no countdown) is shifted down, and the scroll height
  // would count that shift as overflow and shrink the question for no reason.
  const bodyStyle = getComputedStyle(document.body);
  const overflows = () => document.body.offsetHeight + parseFloat(bodyStyle.marginTop) + parseFloat(bodyStyle.marginBottom) > height;
  // A long question first gives up the question panel's padding, then its text shrinks.
  container.classList.remove("is-tight");
  if (!state.game.active || !overflows()) return;
  container.classList.add("is-tight");
  if (!overflows()) return;
  let size = parseFloat(getComputedStyle(el.question).fontSize);
  const smallest = size * 0.6;
  while (overflows() && size > smallest) {
    size -= 1;
    el.question.style.fontSize = `${size}px`;
  }
}

/** Review text for a question, with any blank filled in and highlighted. */
function reviewQuestionHtml(text, answer) {
  const parts = splitBlank(text);
  if (!parts) return escapeHtml(text);
  return `${escapeHtml(parts[0])}<span class="blank is-filled">${escapeHtml(answer)}</span>${escapeHtml(parts[1])}`;
}

function showQuestion() {
  const { game } = state;
  if (game.index >= game.questions.length) {
    endGame();
    return;
  }
  if (isParty() && !game.party.ready) {
    showTurn();
    return;
  }
  const question = game.questions[game.index];
  const correctText = question.opts[question.ans];
  if (!isPractice()) rememberSeen(question.id);
  setVisible(el.practiceNext, false);

  renderQuestionText(question.q);
  replayEntrance(el.question);
  const difficulty = DIFFICULTY_LABELS[question.difficulty] || { label: question.difficulty };
  el.difficultyTag.innerHTML = `${modeDot(escapeHtml(question.difficulty))}${escapeHtml(difficulty.label)}`;
  el.difficultyTag.className = `tag difficulty ${question.difficulty}`;
  el.categoryTag.innerHTML = `${categoryIcon(question.category)}${escapeHtml(question.category)}`;

  el.options.innerHTML = "";
  shuffled(question.opts).forEach((option, i) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "option";
    button.innerHTML = optionContent("ABCD"[i], option);
    button.dataset.correct = String(option === correctText);
    button.dataset.answer = option;
    button.disabled = true;
    el.options.appendChild(button);
  });

  // The timer starts right away; the answers unlock a moment later, so a stray tap from the
  // last question can't land on this one.
  answerLocked = true;
  el.options.classList.add("is-reading");
  renderProgress();
  if (isPractice()) resetTimerDisplay(); // Practice has no timer
  else startTimer();
  clearTimeout(unlockHandle);
  unlockHandle = setTimeout(() => enableAnswers(), isBlitz() ? BLITZ.answerLockMs : TIMING.answerLockMs);
  fitQuestion(); // last, once the header, progress and timer are in place
}

/** Party: "Pass to <name>", with the scores so far, until that player taps I'm ready. The
 *  question isn't drawn before then, so nobody gets a head start. */
function showTurn() {
  const { game } = state;
  const { players, perPlayer } = game.party;
  const player = partyPlayer();
  const turn = Math.floor(game.index / players.length) + 1;
  byId("party-turn-card").innerHTML = `
    <span class="party-turn-avatar" aria-hidden="true">${avatarHtml(player.avatar)}</span>
    <p class="party-turn-pass">${game.index === 0 ? "First up" : "Pass to"}</p>
    <h2 id="party-turn-name">${escapeHtml(player.name)}</h2>
    <p class="party-turn-count">Question ${turn} of ${perPlayer}</p>
    ${game.index < players.length ? "" : `<ol class="party-turn-scores">${players.map((other) => `
      <li${other === player ? ' class="is-next"' : ""}><span>${escapeHtml(other.name)}</span><strong>${other.score.toLocaleString()}</strong></li>`).join("")}</ol>`}`;
  showQuestionLayout(false); // the last question can be taller than this card
  setVisible(byId("party-turn"), true, "flex");
  replayEntrance(byId("party-turn-card"));
  byId("party-ready-btn").focus({ preventScroll: true });
}

function startTurn() {
  if (!isParty() || !state.game.active) return;
  state.game.party.ready = true;
  setVisible(byId("party-turn"), false);
  showQuestionLayout(true);
  showQuestion();
}

/** Lets the answers be tapped. */
function enableAnswers() {
  clearTimeout(unlockHandle);
  unlockHandle = null;
  el.options.classList.remove("is-reading");
  el.options.querySelectorAll(".option").forEach((button) => { button.disabled = false; });
  answerLocked = false;
}

/** Carries on after a pause: the timer picks up where it stopped and the answers unlock. */
function continueQuestion(fromSeconds) {
  if (!isPractice()) startTimer(fromSeconds);
  enableAnswers();
}

/** Whether the current question is still waiting for an answer (timer running or reading). */
const questionOpen = () => Boolean(timerHandle || unlockHandle);

/** Remembers shown questions so later rounds can prefer ones the player hasn't seen recently. */
function rememberSeen(id) {
  state.recentQuestionIds = rememberQuestion(state.recentQuestionIds, id, state.questions.length);
  saveRecentQuestionIds(state.recentQuestionIds);
}

// Time left is computed from a deadline, so it stays accurate when the browser throttles
// timers. When the app goes to the background the timer pauses instead (see pauseRound),
// and `fromSeconds` restarts it with the time that was left.
function startTimer(fromSeconds = null) {
  const limit = roundSeconds();
  const start = fromSeconds ?? limit;
  const deadline = performance.now() + start * 1000;
  secondsLeft = start;
  stopTimer();
  const tick = () => {
    secondsLeft = Math.max(0, (deadline - performance.now()) / 1000);
    el.timerDisplay.textContent = Math.ceil(secondsLeft);
    el.timerFill.style.width = `${(secondsLeft / limit) * 100}%`;
    const danger = secondsLeft <= TIMING.timerDangerSeconds;
    const warning = !danger && secondsLeft <= TIMING.timerWarningSeconds;
    el.timerFill.className = danger ? "danger" : warning ? "warning" : "";
    el.timerDisplay.className = danger ? "red" : warning ? "yellow" : "green";
    if (secondsLeft <= 0) handleAnswer(null);
  };
  tick();
  timerHandle = setInterval(tick, 100);
}

/** Shows a full timer while the answers are still locked. */
function resetTimerDisplay() {
  stopTimer();
  const limit = roundSeconds();
  secondsLeft = limit;
  el.timerDisplay.textContent = limit;
  el.timerDisplay.className = "green";
  el.timerFill.style.width = "100%";
  el.timerFill.className = "";
}

function stopTimer() {
  clearInterval(timerHandle);
  timerHandle = null;
}

// ---------- pausing when the app goes to the background ----------

let pausedSecondsLeft = null;

/** Stops the clock on an unanswered question and covers it until the player taps Resume. */
function pauseRound() {
  if (!state.game.active || isPractice()) return; // nothing is timed in Practice
  if (!timerHandle) return; // answered already (or not started)
  stopTimer();
  clearTimeout(unlockHandle); // may still be in the moment before the answers unlock
  unlockHandle = null;
  pausedSecondsLeft = secondsLeft;
  answerLocked = true;
  setVisible(el.pauseOverlay, true, "flex");
}

function resumeRound() {
  if (pausedSecondsLeft === null) return;
  setVisible(el.pauseOverlay, false);
  const remaining = pausedSecondsLeft;
  pausedSecondsLeft = null;
  continueQuestion(remaining);
}

// ---------- ending a round early ----------

let endRoundRequested = false;

/** The ✕ in the header. Stops the clock while the player decides; Keep Playing picks up where it left off. */
function askToEndRound() {
  if (!state.game.active) return;
  let resume = () => {};
  if (questionOpen()) {
    const timed = Boolean(timerHandle);
    stopTimer();
    clearTimeout(unlockHandle);
    unlockHandle = null;
    const remaining = timed ? secondsLeft : null;
    answerLocked = true;
    resume = () => continueQuestion(remaining);
  } else if (advanceHandle) {
    clearTimeout(advanceHandle);
    advanceHandle = null;
    resume = nextQuestion;
  }
  endRoundRequested = false;
  openOverlay("quit-overlay", {
    initialFocus: "#quit-keep-btn",
    onClose: () => {
      if (!endRoundRequested) resume();
    },
  });
}

function clearPause() {
  pausedSecondsLeft = null;
  setVisible(el.pauseOverlay, false);
}

/**
 * Puts the points / answer message in the gap between the question and the answers, so it
 * never covers the top bar or the answer buttons. If a long question leaves too little room,
 * it sits just above the answers, over the end of the question (already answered, and the
 * message soon fades).
 */
function placeFeedback() {
  const parent = el.feedback.offsetParent;
  if (!parent) return;
  const box = parent.getBoundingClientRect();
  // The question's box can stretch to fill the screen, so measure its text instead.
  const range = document.createRange();
  range.selectNodeContents(el.question);
  const text = range.getBoundingClientRect();
  const question = text.height ? text : el.question.getBoundingClientRect();
  const options = el.options.getBoundingClientRect();
  const height = el.feedback.offsetHeight;
  const gapTop = question.bottom;
  const gapBottom = options.top;
  // In the middle of the gap if it fits; otherwise just above the answers, so at most the
  // question's last line is covered.
  const top = gapBottom - gapTop >= height + 8
    ? (gapTop + gapBottom) / 2 - height / 2
    : Math.max(question.top, gapBottom - height - 6);
  el.feedback.style.top = `${Math.round(top - box.top + parent.scrollTop)}px`;
}

function showFeedback(message, type, detail = "") {
  el.feedback.innerHTML = "";
  const line = document.createElement("div");
  line.className = "feedback-main";
  line.textContent = message;
  el.feedback.appendChild(line);
  if (detail) {
    const detailLine = document.createElement("div");
    detailLine.className = "feedback-detail";
    detailLine.textContent = detail;
    el.feedback.appendChild(detailLine);
  }
  el.feedback.className = type;
  placeFeedback();
  void el.feedback.offsetHeight;
  el.feedback.classList.add("visible");
  setTimeout(() => {
    el.feedback.classList.remove("visible");
    el.feedback.classList.add("fading");
  }, TIMING.feedbackShowMs);
}

function recordCorrectAnswer(question, elapsedSeconds) {
  const { game, playerStats } = state;
  const mode = activeMode();
  playerStats.totalCorrectClicks += 1;
  playerStats.correctCountByMode[mode] += 1;
  playerStats.correctSecondsByMode[mode] += Math.max(0, Math.round(elapsedSeconds));
  if (playerStats.correctByCategory[question.category] !== undefined) playerStats.correctByCategory[question.category] += 1;
  playerStats.currentStreak += 1;
  playerStats.allTimeBestStreak = Math.max(playerStats.allTimeBestStreak, playerStats.currentStreak);

  // Right answers earn level points, weighted by difficulty. In the Daily Challenge only the
  // day's first try counts, so failing on purpose to replay it doesn't pay. Saved right away so
  // progress survives closing the app.
  const isDaily = game.mode === GAME_MODE_DAILY;
  if (!isDaily) state.profile.nonDailyCorrectAnswers += 1;
  if (!isDaily || game.attemptNumber === 1) {
    state.profile.levelPoints += MODES[mode].levelWeight;
    saveProfile(state.profile);
  }
  game.streak += 1;
  game.maxStreak = Math.max(game.maxStreak, game.streak);
  state.bonusStreak += 1;
}

/** Counts an answer (right, wrong or out of time) toward its category's accuracy. */
function tallyCategory(category, isCorrect) {
  const { answeredByCategory, rightByCategory } = state.playerStats;
  if (answeredByCategory[category] === undefined) return;
  answeredByCategory[category] += 1;
  if (isCorrect) rightByCategory[category] += 1;
}

function recordIncorrectAnswer() {
  state.playerStats.currentStreak = 0;
  state.game.streak = 0;
  resetBonusStreak();
}

/** `selectedButton` is null when time runs out. */
function handleAnswer(selectedButton) {
  if (answerLocked) return;
  answerLocked = true;
  stopTimer();

  const { game } = state;
  const question = game.questions[game.index];
  const isCorrect = selectedButton?.dataset.correct === "true";
  const buttons = [...el.options.querySelectorAll(".option")];
  buttons.forEach((button) => {
    button.disabled = true;
    if (button.dataset.correct === "true") button.classList.add("correct");
    else button.classList.add("grayed");
  });
  fillQuestionBlank(question.opts[question.ans]);

  // Wrong answers (and running out of time) go on the practice list; right ones come off it.
  // With Practice turned off in Settings, the list isn't added to. A party's answers aren't
  // the current player's, so they leave the list and all saved stats alone.
  if (!isParty() && (isCorrect || isPracticeOn())) {
    state.practice = isCorrect ? recordRight(state.practice, question.id) : recordMiss(state.practice, question.id);
    writePractice(state.practice);
  }

  if (isPractice()) {
    answerPractice(question, selectedButton, isCorrect);
    return;
  }

  const player = isParty() ? partyPlayer() : null;
  if (!player) tallyCategory(question.category, isCorrect);
  if (isCorrect) {
    if (!player) recordCorrectAnswer(question, roundSeconds() - secondsLeft);
    const points = calculatePoints({
      mode: activeMode(),
      secondsLeft,
      seconds: roundSeconds(),
      streak: player ? 0 : state.bonusStreak,
      dailyBonusActive: !player && isDailyBonusActive(),
      dailyBonusMultiplier: DAILY.baseBonusMultiplier,
    });
    game.score += points.total;
    game.correct += 1;
    if (player) {
      player.score += points.total;
      player.correct += 1;
    }
    const parts = [`+${points.base} base`];
    if (points.speedBonus) parts.push(`+${points.speedBonus} speed`);
    if (points.streakBonus) parts.push(`+${points.streakBonus} streak`);
    if (points.dailyBonus) parts.push(`+${points.dailyBonus} daily`);
    if (isSurvival()) {
      const best = state.playerStats.bestSurvival;
      showFeedback("Right!", "correct", best && game.correct > best ? `New best: ${game.correct} in a row` : `${game.correct} in a row`);
    } else {
      showFeedback(`+${points.total} pts`, "correct", parts.join(" · "));
    }
    updateStreakHud({ animate: true });
    vibrate(VIBRATION.correct);
    playSound("correct");
    fireConfetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } });
  } else {
    if (!player) recordIncorrectAnswer();
    vibrate(selectedButton ? VIBRATION.wrong : VIBRATION.timeout);
    playSound("wrong");
    if (selectedButton) {
      selectedButton.classList.remove("grayed");
      selectedButton.classList.add("incorrect");
    }
    showFeedback(
      selectedButton ? pickRandom(INCORRECT_MESSAGES) : "Time's up!",
      selectedButton ? "incorrect" : "timeout",
      `Answer: ${question.opts[question.ans]}`,
    );
  }

  game.review.push({
    question: question.q,
    selectedAnswer: selectedButton ? selectedButton.dataset.answer : TIMED_OUT_ANSWER,
    isCorrect,
    correctAnswer: question.opts[question.ans],
    scriptureRef: String(question.ref || "").trim(),
    player: player?.name,
  });
  renderProgress();

  const pace = isBlitz() ? BLITZ : TIMING;
  advanceHandle = setTimeout(nextQuestion, isCorrect ? pace.autoAdvanceCorrectMs : pace.autoAdvanceWrongMs);
}

/** Moves on after an answer. In Survival a miss ends the run. */
function nextQuestion() {
  advanceHandle = null;
  const { game } = state;
  if (isSurvival() && !game.review.at(-1)?.isCorrect) {
    endGame();
    return;
  }
  game.index += 1;
  if (isParty()) game.party.ready = false;
  showQuestion();
}

/** Practice: no points, streak or levels; show where to read about it and wait for Next. */
function answerPractice(question, selectedButton, isCorrect) {
  const { game } = state;
  if (isCorrect) {
    game.correct += 1;
    state.playerStats.practiceCorrect += 1; // for the 📖 Learner badge
    showFeedback("Right!", "correct", "Off your practice list");
    vibrate(VIBRATION.correct);
    playSound("correct");
    fireConfetti({ particleCount: 50, spread: 60, origin: { y: 0.6 } });
  } else {
    vibrate(VIBRATION.wrong);
    playSound("wrong");
    selectedButton.classList.remove("grayed");
    selectedButton.classList.add("incorrect");
    showFeedback(pickRandom(INCORRECT_MESSAGES), "incorrect", `Answer: ${question.opts[question.ans]}`);
  }
  game.review.push({
    question: question.q,
    selectedAnswer: selectedButton.dataset.answer,
    isCorrect,
    correctAnswer: question.opts[question.ans],
    scriptureRef: String(question.ref || "").trim(),
  });
  renderProgress();

  const ref = String(question.ref || "").trim();
  el.practiceRef.innerHTML = hasScriptureReference(ref)
    ? `${icon("book")} Read about it: <a href="${escapeHtml(bibleGatewayUrl(ref))}" target="_blank" rel="noopener noreferrer">${escapeHtml(ref)}</a>`
    : "";
  setVisible(el.practiceRef, Boolean(el.practiceRef.innerHTML));
  byId("practice-next-btn").innerHTML = `${game.index + 1 >= game.questions.length ? "See results" : "Next"} ${icon("next")}`;
  setVisible(el.practiceNext, true, "flex");
  fitQuestion(); // the reference and Next sit under the answers and must stay on screen
  byId("practice-next-btn").focus({ preventScroll: true });
}

function nextPracticeQuestion() {
  if (!isPractice() || !state.game.active) return;
  setVisible(el.practiceNext, false);
  state.game.index += 1;
  showQuestion();
}

// ---------- end of round ----------

/** 🧭 Explorer: checks off this round's topic after enough right answers. */
function recordTopicPassed() {
  const { game, playerStats } = state;
  if (game.correct < EXPLORER.needed || !EXPLORER.topics.includes(game.topic)) return;
  if (!playerStats.topicsPassed.includes(game.topic)) playerStats.topicsPassed = [...playerStats.topicsPassed, game.topic];
}

async function endGame() {
  const { game } = state;
  game.active = false;
  showQuestionLayout(false);

  if (isPractice()) {
    // 🧹 Clean Slate: this round emptied a list of 5 or more (clearing the list doesn't count).
    if (practiceStartSize >= PRACTICE.cleanSlateMin && practiceCount() === 0) state.playerStats.practiceCleared += 1;
    await save({ playerStats: state.playerStats });
    renderPracticeSummary(checkNewBadges());
    playSound("finish");
    showSummary(null);
    return;
  }

  if (isParty()) {
    renderPartySummary();
    playSound("finish");
    fireConfetti({ particleCount: 160, spread: 100, origin: { y: 0.5 } });
    showSummary(null);
    return;
  }

  if (isSurvival() || isBlitz()) {
    // These keep their own best; high scores, history and the badges built on them are for Classic.
    const { playerStats } = state;
    playerStats.lastGameMaxStreak = game.maxStreak;
    const key = isSurvival() ? "bestSurvival" : "bestBlitz";
    const result = isSurvival() ? game.correct : game.score;
    const previous = playerStats[key];
    const isBest = result > previous;
    playerStats[key] = Math.max(previous, result);
    if (isBlitz()) {
      playerStats.bestBlitzCorrect = Math.max(playerStats.bestBlitzCorrect, game.correct);
      recordTopicPassed();
    }
    await save({ playerStats });
    renderSummary({
      percent: Math.round((game.correct / game.review.length) * 100), newBadges: checkNewBadges(), best: { value: playerStats[key], isNew: isBest },
    });
    if (isBest && previous) fireConfetti({ particleCount: 160, spread: 100, origin: { y: 0.5 } });
    playSound("finish");
    showSummary({ highScore: null, level: getPlayerLevel() > game.startLevel ? getPlayerLevel() : null });
    return;
  }

  const percent = Math.round((game.correct / QUESTIONS_PER_GAME) * 100);
  const isDaily = game.mode === GAME_MODE_DAILY;
  const mode = activeMode();
  state.playerStats.lastGameMaxStreak = game.maxStreak;

  let isNewHighScore = false;
  let dailyResult = null;
  const changes = { playerStats: state.playerStats };

  if (isDaily) {
    const dateKey = game.dailyRecord?.dateKey || getLocalDateKey();
    dailyResult = recordDailyResult({ dateKey, score: game.score, percent, correct: game.correct });
    Object.assign(changes, { dailyRecord: dailyResult.record, dailyStats: state.dailyStats });
  } else {
    recordTopicPassed();
    const record = {
      timestamp: new Date().toISOString(),
      correct: game.correct,
      total: QUESTIONS_PER_GAME,
      score: game.score,
      percent,
      difficultyMode: mode,
      categories: Object.fromEntries(CATEGORIES.map((category) => [
        category, game.questions.filter((question) => question.category === category).length,
      ])),
    };
    const previousBest = getTopScores(state.highScores, mode, 1)[0]?.score;
    isNewHighScore = game.score > 0 && (previousBest === undefined || game.score > previousBest);
    state.highScores = trimHighScores([...state.highScores, {
      score: game.score, timestamp: record.timestamp, correct: game.correct, total: QUESTIONS_PER_GAME, difficultyMode: mode,
    }]);
    state.history.push(record);
    Object.assign(changes, { addHistory: record, highScores: state.highScores });
  }

  const historyId = await save(changes);
  if (changes.addHistory && historyId !== undefined) changes.addHistory.id = historyId;

  renderSummary({ percent, isDaily, dailyResult, newBadges: checkNewBadges() });

  // Celebrations play when the player reaches the summary (after the review, if any).
  pendingCelebrations = {
    highScore: isNewHighScore ? game.score : null,
    level: getPlayerLevel() > game.startLevel ? getPlayerLevel() : null,
    dailyCompleted: Boolean(dailyResult?.passed),
  };
  playSound("finish");
  showSummary(pendingCelebrations);
}

/**
 * The summary's centerpiece: the score inside a ring that fills to the share answered right.
 * Its color says how it went: gold for a perfect round, green for 6 or more of 10, orange for
 * 4 or 5, and a calm blue-grey below that.
 */
function scoreRingHtml(correct, total, caption = `of ${total} right`) {
  const share = total ? correct / total : 0;
  const tier = share === 1 ? "perfect" : share >= 0.6 ? "good" : share >= 0.4 ? "fair" : "low";
  return `<span class="score-ring is-${tier}" style="--share:${share.toFixed(3)}">
      <svg class="score-ring-art" viewBox="0 0 120 120" aria-hidden="true">
        <circle class="score-ring-track" cx="60" cy="60" r="52" pathLength="100"/>
        <circle class="score-ring-fill" cx="60" cy="60" r="52" pathLength="100"/>
      </svg>
      <span class="summary-score-big">${correct}</span>
    </span>
    <span class="summary-score-of">${caption}</span>`;
}

/** The end of a practice round: how it went and what's left on the list. */
function renderPracticeSummary(newBadges = []) {
  const { game } = state;
  const total = game.questions.length;
  const left = practiceCount();
  const dots = game.review.map((entry) => resultDot(entry.isCorrect)).join("");
  const status = left
    ? `${game.correct} off your list · ${left} still to practise`
    : `${icon("sparkles")} Your practice list is clear!`;
  el.summary.innerHTML = `
    <header class="summary-head">
      <p class="summary-eyebrow is-practice">${icon("book")} Practice</p>
      <h2 class="summary-headline">${escapeHtml(left ? `Well done, ${state.profile.name}!` : `All clear, ${state.profile.name}!`)}</h2>
      <p class="summary-score" aria-label="${game.correct} of ${total} right">
        ${scoreRingHtml(game.correct, total)}
      </p>
      <p class="summary-dots" role="img" aria-label="${game.correct} right, ${total - game.correct} wrong">${dots}</p>
      ${newBadgesHtml(newBadges)}
    </header>
    <div class="summary-daily summary-practice${left ? "" : " is-complete"}">
      <p class="summary-daily-status">${status}</p>
      <p class="summary-daily-meta">Practice rounds don't change your scores or level.${left ? ' <button type="button" id="practice-clear-btn" class="link-button">Clear list</button>' : ""}</p>
    </div>
    <button type="button" id="summary-review-btn">${icon("book")} Review answers</button>
    <div class="summary-spacer"></div>
    <div class="summary-actions is-daily">
      ${left ? `<button type="button" id="practice-again-btn">${icon("retry")} Practice again</button>` : ""}
      <button type="button" id="restart-change">${icon("home")} Home</button>
    </div>`;
  byId("practice-again-btn")?.addEventListener("click", () => startPracticeGame());
  byId("practice-clear-btn")?.addEventListener("click", async () => {
    if (!(await askConfirm(CLEAR_PRACTICE_CONFIRM))) return;
    clearPractice();
    renderPracticeSummary();
  });
  byId("summary-badges-btn")?.addEventListener("click", () => openStats({ section: "badges" }));
  byId("restart-change").addEventListener("click", () => goHome());
  byId("summary-review-btn").addEventListener("click", () => showReview());
  countUp(el.summary.querySelector(".summary-score-big"), game.correct, { duration: 500 });
}

function showReview() {
  const review = state.game.review;
  const missed = review.filter((entry) => !entry.isCorrect).length;
  const verseLink = (ref) => (hasScriptureReference(ref)
    ? `<a class="review-link" href="${escapeHtml(bibleGatewayUrl(ref))}" target="_blank" rel="noopener noreferrer">${icon("book")} <span class="review-link-ref">${escapeHtml(ref)}</span> <span class="review-link-site">· Bible Gateway (NIV)</span></a>`
    : "");
  const cards = review.map((entry, index) => {
    const timedOut = entry.selectedAnswer === TIMED_OUT_ANSWER;
    const answers = entry.isCorrect
      ? `<p class="review-answer is-right">${escapeHtml(entry.correctAnswer)}</p>`
      : `<p class="review-answer is-yours">${timedOut ? "Ran out of time" : `<span class="review-answer-label">You said</span> <s>${escapeHtml(entry.selectedAnswer)}</s>`}</p>
         <p class="review-answer is-right"><span class="review-answer-label">Answer</span> ${escapeHtml(entry.correctAnswer)}</p>`;
    return `
    <article class="review-card ${entry.isCorrect ? "is-correct" : "is-wrong"}">
      <div class="review-header">
        <span class="review-result-badge ${entry.isCorrect ? "correct" : "incorrect"}" role="img" aria-label="${entry.isCorrect ? "Correct" : "Incorrect"}">${icon(entry.isCorrect ? "check" : "x")}</span>
        <h3 class="review-question-title"><span class="review-number">${index + 1}.</span>${entry.player ? ` <span class="review-player">${escapeHtml(entry.player)}</span>` : ""} ${reviewQuestionHtml(entry.question, entry.correctAnswer)}</h3>
      </div>
      ${answers}
      ${verseLink(entry.scriptureRef)}
    </article>`;
  }).join("");
  const subtitle = missed
    ? `${review.length - missed} right · ${missed} to look over, marked in red.`
    : "All right! Tap a verse to read more.";

  el.review.innerHTML = `
    <h2>Your answers</h2>
    <p id="round-review-subtitle">${subtitle}</p>
    <section id="review-questions-list">${cards}</section>
    <div id="round-review-actions"><button type="button" id="review-continue">Back to results</button></div>`;
  byId("review-continue").addEventListener("click", () => {
    showSummary(null);
    byId("summary-review-btn")?.focus({ preventScroll: true });
  });
  setVisible(el.summary, false);
  setVisible(el.review, true);
  el.review.scrollTop = 0;
  byId("review-continue").focus({ preventScroll: true });
}

// The buttons at the bottom of the summary.
// Normal round: one large Play, with Home as a smaller text button underneath.
// Daily Challenge: leaving is the usual next step, so "Home" is a full-size button.
// Not complete yet: Try Again comes first and Share is a small extra.
function summaryActionsHtml(isDaily, passed) {
  const home = (label) => `<button type="button" id="restart-change">${icon("home")} ${label}</button>`;
  if (!isDaily) return `<button type="button" id="restart-same">${icon("play")} Play again</button>` + home("Home");
  const shareStatus = '<p id="share-status" class="share-status" role="status"></p>';
  if (passed) {
    return `<button type="button" id="share-daily-btn">${icon("share")} Share result</button>` + home("Home") + shareStatus;
  }
  return `<button type="button" id="daily-retry-btn">${icon("retry")} Try again</button>`
    + home("Home")
    + `<button type="button" id="share-daily-btn" class="is-small">${icon("share")} Share result</button>`
    + shareStatus;
}

// The summary reads like Home: the result at the top, then the next step at the bottom
// (difficulty, a large Play, and Home as a smaller text button).
// `best` is given for Survival and Blitz: the player's best so far, and whether this round set it.
function renderSummary({ percent, isDaily = false, dailyResult = null, newBadges = [], best = null }) {
  const { game } = state;
  const survival = isSurvival();
  const wrong = game.review.length - game.correct;
  // A long Survival run would need rows of dots, and they'd all be green but the last.
  const dots = survival ? "" : `<p class="summary-dots" role="img" aria-label="${game.correct} right, ${wrong} wrong">${game.review.map((entry) => resultDot(entry.isCorrect)).join("")}</p>`;
  const name = escapeHtml(state.profile.name);
  const headline = !survival ? escapeHtml(summaryHeadline(game.correct, state.profile.name))
    : best.isNew ? `New best run, ${name}!` : game.correct >= 5 ? `Great run, ${name}!` : `Good try, ${name}!`;
  const eyebrow = isDaily ? `${icon("target")} Daily Challenge` : survival ? `${icon("flame")} Survival` : isBlitz() ? `${icon("zap")} Blitz` : "";
  const topic = !isDaily && state.game.topic !== "all" ? TOPICS[state.game.topic].label : "";
  let dailyHtml = "";
  if (isDaily) {
    const record = dailyResult.record;
    const streak = state.dailyStats.currentDailyStreak;
    dailyHtml = `
      <div class="summary-daily${dailyResult.passed ? " is-complete" : ""}">
        <p class="summary-daily-status">${dailyResult.passed
          ? `${icon("check")} Daily Challenge complete (${DAILY.successPercent}%+)`
          : `Not complete yet: ${DAILY.successPercent}% needed`}</p>
        <p class="summary-daily-meta">Best today: ${record.bestScore.toLocaleString()} · Tries: ${record.attempts} · ${icon("flame")} Streak: ${streak}</p>
      </div>`;
  }
  const carryBonus = getStreakBonus(state.bonusStreak);
  const carryBanner = !isDaily && carryBonus > 0
    ? `<div class="streak-carryover-banner" role="status">
         <span class="streak-carryover-badge">${icon("flame")} Hot streak</span>
         <span>Play again now to keep your <strong>+${carryBonus}</strong> bonus</span>
       </div>`
    : "";

  el.summary.innerHTML = `
    <header class="summary-head">
      ${eyebrow || topic ? `<p class="summary-eyebrow${isDaily ? "" : " is-game"}">${[eyebrow, escapeHtml(topic)].filter(Boolean).join(" · ")}</p>` : ""}
      <h2 class="summary-headline">${headline}</h2>
      <p class="summary-score" aria-label="${survival ? `${game.correct} right in a row` : `${game.correct} of ${QUESTIONS_PER_GAME} right, ${percent}%`}">
        ${survival ? scoreRingHtml(game.correct, Math.max(best.value, 1), "right in a row") : scoreRingHtml(game.correct, QUESTIONS_PER_GAME)}
      </p>
      <p class="summary-points">${survival ? (best.isNew ? "Your longest run yet" : `Your best run: ${best.value}`)
    : `<span id="summary-points">${game.score.toLocaleString()}</span> points${best ? ` · ${best.isNew ? "New best score!" : `Best score ${best.value.toLocaleString()}`}` : ""}`}</p>
      ${dots}
      ${newBadgesHtml(newBadges)}
    </header>
    ${dailyHtml}
    <button type="button" id="summary-review-btn">${icon("book")} Review answers</button>
    ${carryBanner}
    <div class="summary-spacer"></div>
    ${isDaily ? "" : '<button type="button" id="summary-setup-btn" class="setup-btn" aria-haspopup="dialog"></button>'}
    <div class="summary-actions${isDaily ? " is-daily" : ""}">${summaryActionsHtml(isDaily, dailyResult?.passed)}</div>`;

  byId("restart-same")?.addEventListener("click", () => {
    if (!state.celebrationActive) startNormalGame({ keepStreak: true });
  });
  byId("daily-retry-btn")?.addEventListener("click", () => {
    if (!state.celebrationActive) startDailyGame();
  });
  countUp(el.summary.querySelector(".summary-score-big"), game.correct, { duration: 500 });
  if (!survival) countUp(byId("summary-points"), game.score, { duration: 900 });
  byId("restart-change").addEventListener("click", () => {
    if (!state.celebrationActive) goHome();
  });
  // Change the game, difficulty or topic for the next round; Play then uses it.
  wireSummarySetup();
  byId("summary-badges-btn")?.addEventListener("click", () => {
    if (!state.celebrationActive) openStats({ section: "badges" });
  });
  byId("summary-review-btn").addEventListener("click", () => {
    if (!state.celebrationActive) showReview();
  });
  byId("share-daily-btn")?.addEventListener("click", () => shareDailyResult(dailyResult.record.dateKey));
}

/** Party: everyone's place, with a shared one for a tie. */
function renderPartySummary() {
  const { game } = state;
  const { perPlayer } = game.party;
  const standings = partyStandings(game.party.players);
  const winners = standings.filter((player) => player.place === 1);
  el.summary.innerHTML = `
    <header class="summary-head">
      <p class="summary-eyebrow is-game">${icon("users")} Party${game.topic === "all" ? "" : ` · ${escapeHtml(TOPICS[game.topic].label)}`}</p>
      <h2 class="summary-headline">${winners.length > 1 ? "It's a tie!" : `${escapeHtml(winners[0].name)} wins!`}</h2>
      <ol class="party-standings">${standings.map((player) => `
        <li class="${player.place === 1 ? "is-winner" : ""}">
          ${rankBadge(player.place)}
          <span class="party-avatar" aria-hidden="true">${avatarHtml(player.avatar)}</span>
          <span class="party-name">${escapeHtml(player.name)}</span>
          <span class="party-result"><strong>${player.score.toLocaleString()}</strong><span>${player.correct} of ${perPlayer} right</span></span>
        </li>`).join("")}</ol>
    </header>
    <button type="button" id="summary-review-btn">${icon("book")} Review answers</button>
    <div class="summary-spacer"></div>
    <button type="button" id="summary-setup-btn" class="setup-btn" aria-haspopup="dialog"></button>
    <div class="summary-actions">${summaryActionsHtml(false)}</div>`;
  wireSummarySetup();
  const { players } = game.party;
  byId("restart-same").addEventListener("click", () => {
    if (state.gameType === GAME_MODE_PARTY) startPartyGame({ players, perPlayer }); // the same people again
    else startNormalGame();
  });
  byId("restart-change").addEventListener("click", goHome);
  byId("summary-review-btn").addEventListener("click", showReview);
}

async function shareDailyResult(dateKey) {
  const { game } = state;
  const text = buildDailyShareText({
    dateKey,
    results: game.review.map((entry) => entry.isCorrect),
    score: game.score,
    attemptNumber: game.attemptNumber,
    url: location.href.split(/[?#]/)[0].replace(/index\.html$/, ""),
  });
  const status = byId("share-status");
  if (navigator.share) {
    try {
      await navigator.share({ text });
      return;
    } catch (error) {
      if (error?.name === "AbortError") return; // player closed the share sheet
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    status.textContent = "Result copied — paste it anywhere to share.";
  } catch {
    status.textContent = text;
  }
}

function showSummary(celebrations) {
  setVisible(el.review, false);
  setVisible(el.summary, true, ""); // "" lets the stylesheet choose block or grid (landscape)
  ensureBackGuard(); // so Android's Back gesture goes Home instead of closing the app
  pendingCelebrations = null;
  const highScore = celebrations?.highScore ?? null;
  // One card even when a round earns two things.
  if (celebrations?.dailyCompleted) celebrateDailyCompletion(celebrations.level);
  else if (highScore !== null) celebrateHighScore(highScore, celebrations.level);
  else if (celebrations?.level) celebrateLevel(celebrations.level);
}

export function goHome() {
  clearTimeout(advanceHandle);
  clearTimeout(unlockHandle);
  unlockHandle = null;
  stopTimer();
  clearPause();
  setVisible(el.practiceNext, false);
  setVisible(byId("party-turn"), false);
  state.game.active = false;
  resetBonusStreak();
  showScreen("welcome");
  renderPlayerCards();
  renderDailyCard();
  renderPracticeCard();
  showUpdateBannerIfReady();
  maybeShowBackupReminder();
}

// ---------- setup ----------

export function initGame() {
  Object.assign(el, {
    header: document.querySelector("#question-container > header"),
    progress: byId("progress"),
    progressDots: byId("progress-dots"),
    streakHud: byId("streak-hud"),
    streakCount: byId("streak-hud-count"),
    timerDisplay: byId("timer-display"),
    timerFill: byId("timer-fill"),
    question: byId("question"),
    questionMeta: document.querySelector(".question-meta"),
    scoreDisplay: byId("score-display"),
    dailyTag: byId("daily-tag"),
    practiceTag: byId("practice-tag"),
    practiceNext: byId("practice-next"),
    practiceRef: byId("practice-ref"),
    difficultyTag: byId("difficulty-tag"),
    categoryTag: byId("category-tag"),
    options: byId("options"),
    feedback: byId("feedback"),
    summary: byId("summary"),
    pauseOverlay: byId("pause-overlay"),
    review: byId("round-review"),
    countdownOverlay: byId("countdown-overlay"),
    countdownNumber: byId("countdown-number"),
  });

  el.options.addEventListener("click", (event) => {
    const button = event.target.closest(".option");
    if (button && !button.disabled) handleAnswer(button);
  });

  // Keys 1–4 or A–D answer the current question (the answers are labelled A–D).
  document.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const index = "1234".indexOf(event.key) >= 0 ? "1234".indexOf(event.key) : "abcd".indexOf(event.key.toLowerCase());
    if (event.key.length !== 1 || index < 0 || answerLocked || anyOverlayOpen()) return;
    if (event.target instanceof HTMLInputElement) return;
    const button = el.options.querySelectorAll(".option")[index];
    if (button && !button.disabled) handleAnswer(button);
  });

  byId("start-btn").addEventListener("click", () => startNormalGame());
  byId("practice-next-btn").addEventListener("click", nextPracticeQuestion);
  byId("pause-resume-btn").addEventListener("click", resumeRound);
  byId("quit-btn").addEventListener("click", askToEndRound);
  byId("party-ready-btn").addEventListener("click", startTurn);
  byId("party-end-btn").addEventListener("click", askToEndRound);
  byId("quit-confirm-btn").addEventListener("click", () => {
    endRoundRequested = true;
    closeOverlay("quit-overlay");
    goHome();
  });
  addEventListener("resize", () => fitQuestion()); // turning the phone or resizing the window

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") pauseRound();
  });
  // Back with no overlay open: from the review, back to the results; from the results, Home.
  setScreenBackHandler(() => {
    if (el.review.style.display !== "none") {
      byId("review-continue")?.click();
      return true;
    }
    if (el.summary.style.display === "none") return false;
    if (state.celebrationActive) return true; // wait for the celebration to finish
    goHome();
    return false;
  });
  updateStreakHud();
}
