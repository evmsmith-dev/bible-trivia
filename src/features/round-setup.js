// What the next round will be: the button above Play, the "Set up your game" sheet it opens (game,
// difficulty, topic), and the Party page where players are picked.
import {
  BLITZ, GAME_MODE_BLITZ, GAME_MODE_NORMAL, GAME_MODE_PARTY, GAME_MODE_SURVIVAL, GAME_TYPES, MODES, MODE_KEYS, PARTY, PLAYER_NAME, TOPICS,
} from "../config.js";
import { getAvatar, normalizeMode, sanitizePlayerName } from "../lib/records.js";
import { normalizeTopic, questionsForTopic } from "../lib/topics.js";
import { escapeHtml } from "../lib/utils.js";
import { state } from "../state.js";
import { getActivePlayerId, listPlayers, readRoundSetup, save, writeRoundSetup } from "../storage/store.js";
import { byId } from "../ui/dom.js";
import { icon, modeDot } from "../ui/icons.js";
import { closeOverlay, openOverlay } from "../ui/overlay.js";
import { initReorder } from "../ui/reorder.js";
import { avatarHtml, avatarOptionsHtml } from "./player.js";

/** The questions the chosen topic allows. */
export const topicQuestions = () => questionsForTopic(state.questions, state.topic);

/** Loads the active player's last choices (at startup, and when someone else starts playing). */
export function loadRoundSetup() {
  const saved = readRoundSetup();
  state.gameType = Object.hasOwn(GAME_TYPES, saved.type) ? saved.type : GAME_MODE_NORMAL;
  state.topic = normalizeTopic(saved.topic);
}

/** The button above Play, on Home and on the results: "Classic · Medium · Whole Bible".
 *  Survival sets its own difficulty, so it leaves that out. */
export function renderSetupButtons() {
  const type = GAME_TYPES[state.gameType].label;
  const topic = TOPICS[state.topic];
  const mode = state.gameType === GAME_MODE_SURVIVAL ? [] : [MODES[normalizeMode(state.difficultyMode)].label];
  document.querySelectorAll(".setup-btn").forEach((button) => {
    button.innerHTML = `<span class="setup-btn-text"><strong>${type}</strong> · ${[...mode, topic.short || topic.label].map(escapeHtml).join(" · ")}</span>${icon("chevron-down")}`;
    button.setAttribute("aria-label", `Game setup: ${[type, ...mode, topic.label].join(", ")}. Change`);
  });
}

// ---------- the "Set up your game" sheet ----------
// Choices apply (and are remembered) as they're tapped; Play starts the round from here.

let startRound = () => {};
let keepStreak = false; // opened from the results, where Play carries the streak bonus on

const radio = (selected) => `role="radio" aria-checked="${selected}"`;

function select(container, attribute, value) {
  byId(container).querySelectorAll(`[data-${attribute}]`).forEach((button) => {
    const selected = button.getAttribute(`data-${attribute}`) === value;
    button.classList.toggle("is-selected", selected);
    button.setAttribute("aria-checked", String(selected));
  });
}

/** Updates the open sheet in place, so a tapped button keeps its press animation and focus. */
function syncSetup() {
  const mode = normalizeMode(state.difficultyMode);
  const m = MODES[mode];
  const survival = state.gameType === GAME_MODE_SURVIVAL;
  const seconds = state.gameType === GAME_MODE_BLITZ ? BLITZ.seconds : m.seconds;
  select("setup-types", "type", state.gameType);
  select("setup-modes", "mode", mode);
  byId("setup-mode-detail").textContent = `${m.questionsText} · ${m.basePoints} pts · ${seconds} sec${m.levelWeight > 1 ? ` · ${m.levelWeight}× level` : ""}`;
  // Both stay in the layout, so the sheet doesn't jump when Survival is tapped.
  byId("setup-level-choice").classList.toggle("is-away", survival);
  byId("setup-level-note").classList.toggle("is-away", !survival);
  byId("setup-topic").innerHTML = `<span>${escapeHtml(TOPICS[state.topic].label)}</span>${icon("next")}`;
  byId("setup-topic").setAttribute("aria-label", `Topic: ${TOPICS[state.topic].label}. Change topic`);
  byId("setup-play").innerHTML = state.gameType === GAME_MODE_PARTY ? `${icon("users")} Choose players` : `${icon("play")} Play`;
}

function choose(change) {
  Object.assign(state, change);
  writeRoundSetup({ type: state.gameType, topic: state.topic });
  if (change.difficultyMode) save({ settings: { difficultyMode: state.difficultyMode } });
  renderSetupButtons();
  syncSetup();
}

function openSetup({ fromResults = false } = {}) {
  if (state.celebrationActive) return;
  keepStreak = fromResults;
  syncSetup();
  openOverlay("setup-sheet", { initialFocus: "#setup-types .is-selected" });
  document.querySelector("#setup-sheet .sheet").scrollTop = 0;
}

/** The topic list opens over the setup sheet, at least as tall, so it reads as the next page of
 *  the same sheet. Being its own overlay, Back and Escape return to the setup. */
function openTopics() {
  document.querySelector("#topic-sheet .sheet").style.minHeight = `${document.querySelector("#setup-sheet .sheet").offsetHeight}px`;
  select("topic-options", "topic", state.topic);
  // A compass on the topics already done for the Explorer badge, and a line saying what it means.
  byId("topic-key").hidden = !state.playerStats.topicsPassed.length;
  byId("topic-options").querySelectorAll("[data-topic]").forEach((button) => {
    const done = state.playerStats.topicsPassed.includes(button.dataset.topic);
    button.querySelector(".topic-option-done").innerHTML = done ? `<span aria-hidden="true">🧭</span><span class="visually-hidden">Done for the Explorer badge</span>` : "";
  });
  openOverlay("topic-sheet", { initialFocus: ".topic-option.is-selected" });
}

function initSetupSheet() {
  byId("setup-types").innerHTML = Object.entries(GAME_TYPES).map(([key, type]) => `
    <button type="button" class="setup-type" data-type="${key}" ${radio(false)}>
      <span class="setup-type-name"><span class="type-option-icon is-${key}" aria-hidden="true">${icon(type.icon)}</span>${type.label}</span>
      <span class="setup-type-detail">${type.detail}</span>
    </button>`).join("");
  byId("setup-modes").innerHTML = MODE_KEYS.map((mode) => `
    <button type="button" class="setup-mode" data-mode="${mode}" aria-label="${MODES[mode].label}" ${radio(false)}>${modeDot(mode)}${MODES[mode].shortLabel}</button>`).join("");
  byId("topic-options").innerHTML = Object.entries(TOPICS).map(([key, topic]) => `
    <button type="button" class="topic-option${topic.testament ? ` is-${topic.testament}${topic.category ? " is-testament" : ""}` : ""}" data-topic="${key}" ${radio(false)}>
      <span class="topic-option-name">${escapeHtml(topic.label)}</span>
      <span class="topic-option-detail">${escapeHtml(topic.detail)}</span>
      <span class="topic-option-done"></span>
    </button>`).join("");

  byId("setup-btn").addEventListener("click", () => openSetup());
  byId("setup-types").addEventListener("click", (event) => {
    const type = event.target.closest("[data-type]")?.dataset.type;
    if (type) choose({ gameType: type });
  });
  byId("setup-modes").addEventListener("click", (event) => {
    const mode = event.target.closest("[data-mode]")?.dataset.mode;
    if (mode) choose({ difficultyMode: normalizeMode(mode) });
  });
  byId("setup-topic").addEventListener("click", openTopics);
  byId("topic-options").addEventListener("click", (event) => {
    const topic = event.target.closest("[data-topic]")?.dataset.topic;
    if (!topic) return;
    choose({ topic });
    closeOverlay("topic-sheet");
  });
  byId("setup-play").addEventListener("click", () => {
    closeOverlay("setup-sheet");
    startRound({ keepStreak });
  });
}

// ---------- Party ----------

// Guests last until the app closes: { key, name, avatar }. The key stays the same when a guest is renamed.
// `order`: everyone's key in playing order, once the players have been dragged into one.
const party = { chosen: new Set(), guests: [], order: [], perPlayer: PARTY.defaultLength, nextGuest: 1 };
let startParty = () => {};

/** Saved players and guests in playing order. Anyone not placed yet goes last. */
function partyPeople() {
  const place = ({ key }) => (party.order.includes(key) ? party.order.indexOf(key) : party.order.length);
  return everyone().sort((a, b) => place(a) - place(b));
}
const everyone = () => [
  ...listPlayers().map(({ id, profile }) => {
    const { name, avatarId } = id === getActivePlayerId() ? state.profile : profile;
    return { key: id, name, avatar: getAvatar(avatarId) };
  }),
  ...party.guests.map((guest) => ({ ...guest, guest: true })),
];
const chosenPeople = () => partyPeople().filter((person) => party.chosen.has(person.key));

/** Draws the page. After that only the parts that change are updated: the tiles when someone is added,
 *  edited or removed (renderPeople), otherwise just what's picked (syncParty). So a tapped button
 *  keeps its press animation, and the name box keeps its text and the keyboard. */
function renderParty() {
  const typed = byId("party-guest-input")?.value || ""; // a name being typed survives the redraw
  byId("party-content").innerHTML = `
    <section class="mp-card">
      <h3>Who's in?</h3>
      <p class="mp-hint">Pick ${PARTY.minPlayers} to ${PARTY.maxPlayers} players. You'll pass this device around, taking turns in this order. Hold and drag to change it.</p>
      <div class="party-people" role="group" aria-label="Players"></div>
      <form id="party-guest-form" class="party-guest" novalidate>
        <input id="party-guest-input" type="text" maxlength="${PLAYER_NAME.max}" autocomplete="off" aria-label="Guest's name" aria-describedby="party-message">
        <button type="submit" class="party-add">Add guest</button>
      </form>
      <p id="party-message" class="field-error" aria-live="polite"></p>
    </section>
    <section class="mp-card">
      <fieldset class="mp-field"><legend>Questions each</legend><div class="mp-seg">
        ${PARTY.lengths.map((n) => `<button type="button" class="mp-seg-btn" data-length="${n}">${n}</button>`).join("")}
      </div></fieldset>
      <p class="party-about">${modeDot(normalizeMode(state.difficultyMode))}${MODES[normalizeMode(state.difficultyMode)].label} · ${escapeHtml(TOPICS[state.topic].label)}</p>
    </section>
    <div class="party-actions"><button type="button" id="party-start" class="mp-primary"></button></div>`;
  byId("party-guest-input").value = typed;
  renderPeople();
}

function renderPeople() {
  byId("party-content").querySelector(".party-people").innerHTML = partyPeople().map((person) => {
    const name = escapeHtml(person.name);
    // Saved players are edited on their own page, so only guests get a pencil.
    const edit = person.guest
      ? `<button type="button" class="party-edit" data-edit-guest="${person.key}" aria-label="Edit ${name}">${icon("pencil")}</button>` : "";
    return `<div class="party-tile">
        <button type="button" class="party-person" data-person="${escapeHtml(person.key)}">
          <span class="party-check" aria-hidden="true"></span>
          <span class="party-avatar" aria-hidden="true">${avatarHtml(person.avatar)}</span>
          <span class="party-name">${name}</span>
        </button>${edit}
      </div>`;
  }).join("");
  syncParty();
}

function syncParty() {
  const count = chosenPeople().length;
  const full = count >= PARTY.maxPlayers;
  const ready = count >= PARTY.minPlayers;
  const page = byId("party-content");
  let turn = 0;
  page.querySelectorAll("[data-person]").forEach((button) => {
    const on = party.chosen.has(button.dataset.person);
    // The badge is the person's turn: 1 goes first.
    button.querySelector(".party-check").textContent = on ? (turn += 1) : "";
    button.setAttribute("aria-description", `${on ? `Goes ${turn} of ${count}. ` : ""}Arrow keys change the order.`);
    button.classList.toggle("is-on", on);
    button.setAttribute("aria-pressed", String(on));
    button.disabled = !on && full;
  });
  page.querySelectorAll("[data-length]").forEach((button) => {
    const on = Number(button.dataset.length) === party.perPlayer;
    button.classList.toggle("active", on);
    button.setAttribute("aria-pressed", String(on));
  });
  // The box says why when no one else can be added.
  const input = byId("party-guest-input");
  const noMoreGuests = party.guests.length >= PARTY.maxGuests;
  input.placeholder = full ? `${PARTY.maxPlayers} players picked` : noMoreGuests ? `${PARTY.maxGuests} guests at most` : "Guest's name";
  input.disabled = full || noMoreGuests;
  page.querySelector(".party-add").disabled = input.disabled;
  // Whoever holds the device starts out picked, so say how to give up a place.
  const line = byId("party-message");
  if (full) line.textContent = `${PARTY.maxPlayers} picked. Untick someone to ${noMoreGuests ? "swap players" : "add more"}.`;
  else if (line.classList.contains("is-note")) line.textContent = "";
  line.classList.toggle("is-note", full);
  const start = byId("party-start");
  start.disabled = !ready;
  start.textContent = ready ? "Start party" : `Pick at least ${PARTY.minPlayers} players`;
}

export function openParty() {
  if (!party.chosen.size) party.chosen.add(getActivePlayerId());
  // Someone may have been deleted since the last party.
  const known = new Set(partyPeople().map((person) => person.key));
  party.chosen.forEach((key) => { if (!known.has(key)) party.chosen.delete(key); });
  renderParty();
  openOverlay("party-page", { initialFocus: "#party-title" });
}

/** What's wrong with a guest's name, or "" if it's fine. `key`: the guest being renamed, if any. */
function guestNameProblem(name, key = null) {
  if (!name) return `Names need ${PLAYER_NAME.min} to ${PLAYER_NAME.max} letters.`;
  const taken = partyPeople().some((person) => person.key !== key && person.name.toLowerCase() === name.toLowerCase());
  return taken ? `${name} is already on the list.` : "";
}

const focusInParty = (selector) => byId("party-content").querySelector(selector)?.focus();

// Pictures given to guests, in order, skipping any that someone on the list already has.
const GUEST_AVATARS = ["lion", "donkey", "whale", "sheepdog", "lamb", "camel", "raven", "dove", "fish"].map((name) => `image-${name}`);

function addGuest() {
  const input = byId("party-guest-input");
  const name = sanitizePlayerName(input.value);
  const problem = guestNameProblem(name);
  byId("party-message").textContent = problem;
  if (problem) {
    input.focus();
    return;
  }
  const key = `guest-${party.nextGuest}`;
  const unused = GUEST_AVATARS.find((id) => !partyPeople().some((person) => person.avatar.id === id));
  party.guests.push({ key, name, avatar: getAvatar(unused || GUEST_AVATARS[party.nextGuest % GUEST_AVATARS.length]) });
  party.nextGuest += 1;
  party.chosen.add(key);
  input.value = "";
  renderPeople();
  // Ready for the next name, with the keyboard still open. Once no one else can be added, it closes.
  if (input.disabled) {
    input.blur();
    return;
  }
  input.focus();
  input.scrollIntoView({ block: "center" }); // a new row of tiles pushes the box down
}

function removeGuest(key) {
  party.guests = party.guests.filter((guest) => guest.key !== key);
  party.chosen.delete(key);
  closeOverlay("guest-sheet");
  renderPeople();
  focusInParty(".party-tile:last-child .party-person");
}

// Edit guest: changes are kept in the sheet until Save.
let editingGuest = null;
let guestAvatarId = null;

function openGuestSheet(key) {
  const guest = party.guests.find((one) => one.key === key);
  if (!guest) return;
  editingGuest = key;
  guestAvatarId = guest.avatar.id;
  byId("guest-name-input").value = guest.name;
  byId("guest-name-error").textContent = "";
  byId("guest-avatar-options").innerHTML = avatarOptionsHtml(guestAvatarId);
  openOverlay("guest-sheet", { initialFocus: "#guest-sheet-title" });
  document.querySelector("#guest-sheet .sheet").scrollTop = 0;
}

function saveGuest() {
  const name = sanitizePlayerName(byId("guest-name-input").value);
  const problem = guestNameProblem(name, editingGuest);
  if (problem) {
    byId("guest-name-error").textContent = problem;
    byId("guest-name-input").focus();
    return;
  }
  const guest = party.guests.find((one) => one.key === editingGuest);
  Object.assign(guest, { name, avatar: getAvatar(guestAvatarId) });
  closeOverlay("guest-sheet");
  renderPeople();
  focusInParty(`[data-edit-guest="${guest.key}"]`);
}

function initGuestSheet() {
  byId("guest-form").addEventListener("submit", (event) => { event.preventDefault(); saveGuest(); });
  byId("guest-remove-btn").addEventListener("click", () => removeGuest(editingGuest));
  byId("guest-name-input").addEventListener("input", () => { byId("guest-name-error").textContent = ""; });
  byId("guest-avatar-options").addEventListener("click", (event) => {
    const option = event.target.closest("[data-avatar-id]");
    if (!option) return;
    guestAvatarId = option.dataset.avatarId;
    select("guest-avatar-options", "avatar-id", guestAvatarId);
  });
}

/** `onPlay` starts what's set up; `onPartyStart` starts a party with the players picked. */
export function initRoundSetup({ onPlay, onPartyStart }) {
  startRound = onPlay;
  startParty = onPartyStart;
  initSetupSheet();
  initGuestSheet();
  byId("party-page").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button || button.disabled) return;
    if (button.dataset.person) {
      const key = button.dataset.person;
      if (!party.chosen.delete(key)) party.chosen.add(key);
      syncParty();
    } else if (button.dataset.editGuest) {
      openGuestSheet(button.dataset.editGuest);
    } else if (button.dataset.length) {
      party.perPlayer = Number(button.dataset.length);
      syncParty();
    } else if (button.id === "party-start") {
      const players = chosenPeople().map(({ name, avatar }) => ({ name, avatar }));
      closeOverlay("party-page");
      startParty({ players, perPlayer: party.perPlayer });
    }
  });
  byId("party-page").addEventListener("submit", (event) => { event.preventDefault(); addGuest(); });
  initReorder({
    root: byId("party-page"),
    list: ".party-people",
    scroller: "#party-content",
    ignore: ".party-edit",
    onMove: () => {
      party.order = [...byId("party-content").querySelectorAll("[data-person]")].map((button) => button.dataset.person);
      syncParty();
    },
  });
  // Tapping Add guest doesn't take focus from the name box, so the phone's keyboard doesn't blink shut.
  byId("party-page").addEventListener("mousedown", (event) => { if (event.target.closest(".party-add")) event.preventDefault(); });
}

/** Wires the same button on the results screen (it's redrawn after each round). */
export function wireSummarySetup() {
  renderSetupButtons();
  byId("summary-setup-btn")?.addEventListener("click", () => openSetup({ fromResults: true }));
}
