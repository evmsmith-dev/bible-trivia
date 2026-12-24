// App entry point: load questions and saved data, wire up the screens, register the service worker.
import { reconcileLevelCounter } from "./lib/records.js";
import { state, applySnapshot } from "./state.js";
import {
  initStore, KEYS, listPlayers, loadAll, loadRecentQuestionIds, moveDeviceSettings, readLocal, readPractice, saveProfile, writeLocal,
} from "./storage/store.js";
import { byId, showScreen } from "./ui/dom.js";
import { initOverlays } from "./ui/overlay.js";
import { registerServiceWorker } from "./ui/update-banner.js";
import { initDaily, renderDailyCard } from "./features/daily.js";
import { initPlayer, openWhosPlaying, renderPlayerCards } from "./features/player.js";
import { initBackup, maybeShowBackupReminder } from "./features/backup.js";
import { loadBadges } from "./features/badges.js";
import { initPractice, renderPracticeCard } from "./features/practice.js";
import { initVerse } from "./features/verse.js";
import { initPressFeedback } from "./ui/press.js";

// iPad Safari only shows a button's pressed (:active) look if the page listens for touches.
document.addEventListener("touchstart", () => {}, { passive: true });
// Keep each press visible for a moment, even when the tap opens another screen.
initPressFeedback();
import { initSettings, openHowToPlay } from "./features/settings.js";
import { initRoundSetup, loadRoundSetup, renderSetupButtons } from "./features/round-setup.js";
import { initTheme } from "./ui/theme.js";
import { initSound } from "./ui/sound.js";
import { initStats } from "./features/stats.js";
import { initGame, startDailyGame, startNormalGame, startPartyGame, startPracticeGame } from "./game.js";
import { initMultiplayer } from "./features/multiplayer.js";

async function loadQuestions() {
  const response = await fetch("data/questions.json");
  if (!response.ok) throw new Error(`Questions failed to load (${response.status})`);
  const questions = await response.json();
  state.questions = questions;
  state.questionsById = new Map(questions.map((question) => [question.id, question]));
  // Shown in How to Play, rounded down to the nearest 50 (e.g. "750+").
  const countEl = byId("question-count");
  if (countEl) countEl.textContent = `${Math.floor(questions.length / 50) * 50}+`;
}

/** How to Play opens by itself the first time a player uses the app (a new device, or a newly
 *  added player). Players who already have games or right answers have clearly found their way. */
function welcomeNewPlayer() {
  if (readLocal(KEYS.howToPlaySeen)) return;
  writeLocal(KEYS.howToPlaySeen, "1");
  if (state.history.length || state.profile.nonDailyCorrectAnswers) return;
  openHowToPlay({ firstSection: true });
}

/** Puts a player's saved data into the app (at startup, and when someone else starts playing). */
function activatePlayer(snapshot, { welcome = true } = {}) {
  applySnapshot(snapshot);
  state.recentQuestionIds = loadRecentQuestionIds();
  state.profile = reconcileLevelCounter(state.profile, state.history);
  state.bonusStreak = 0;
  saveProfile(state.profile);
  loadBadges();
  state.practice = readPractice();
  renderPracticeCard();
  renderPlayerCards();
  loadRoundSetup();
  renderSetupButtons();
  renderDailyCard();
  if (welcome) {
    welcomeNewPlayer();
    maybeShowBackupReminder(); // (with "Who's playing?" open, it waits until that closes)
  }
}

async function start() {
  moveDeviceSettings();
  initTheme();
  initSound();
  initOverlays();
  initGame();
  initSettings();
  initRoundSetup({ onPlay: startNormalGame, onPartyStart: startPartyGame });
  initBackup();
  initStats();
  initPlayer({ onPlayerChanged: activatePlayer });

  const [snapshot] = await Promise.all([initStore().then(loadAll), loadQuestions()]);
  initDaily({ startDaily: startDailyGame });
  initPractice({ startPractice: startPracticeGame });
  initVerse(); // not awaited: Home doesn't wait for the verse
  // When more than one person plays on this device, ask who's playing at launch (How to Play
  // waits until a new player is picked).
  const askWhosPlaying = listPlayers().length > 1;
  showScreen("welcome");
  activatePlayer(snapshot, { welcome: !askWhosPlaying });
  document.body.classList.add("is-ready");
  if (askWhosPlaying) openWhosPlaying({ atLaunch: true });
  initMultiplayer(); // after the questions and the player are loaded (a join link opens it at once)

  addEventListener("pagehide", () => saveProfile(state.profile));
  addEventListener("pageshow", renderPlayerCards); // refresh when restored from the back/forward cache
  registerServiceWorker();
}

start().catch((error) => {
  console.error(error);
  byId("welcome").insertAdjacentHTML("beforeend",
    '<p class="load-error" role="alert">Sorry, the game could not load. Please check your connection and refresh.</p>');
});
