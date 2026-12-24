// What the next round will be: the buttons above Play (game, difficulty, topic), the sheets for
// choosing a game and a topic, and the Party page where players are picked.
import { GAME_MODE_NORMAL, GAME_MODE_PARTY, GAME_MODE_SURVIVAL, GAME_TYPES, MODES, PARTY, PLAYER_NAME, TOPICS } from "../config.js";
import { getAvatar, normalizeMode, sanitizePlayerName } from "../lib/records.js";
import { normalizeTopic, questionsForTopic } from "../lib/topics.js";
import { escapeHtml } from "../lib/utils.js";
import { state } from "../state.js";
import { getActivePlayerId, listPlayers, readRoundSetup, writeRoundSetup } from "../storage/store.js";
import { byId } from "../ui/dom.js";
import { icon, modeDot } from "../ui/icons.js";
import { closeOverlay, openOverlay } from "../ui/overlay.js";
import { avatarHtml } from "./player.js";

/** The questions the chosen topic allows. */
export const topicQuestions = () => questionsForTopic(state.questions, state.topic);

const savedType = (type) => (Object.hasOwn(GAME_TYPES, type) && type !== GAME_MODE_PARTY ? type : GAME_MODE_NORMAL);

/** Loads the active player's last choices (at startup, and when someone else starts playing). */
export function loadRoundSetup() {
  const saved = readRoundSetup();
  state.gameType = savedType(saved.type);
  state.topic = normalizeTopic(saved.topic);
}

function choose(change) {
  Object.assign(state, change);
  writeRoundSetup({ type: state.gameType, topic: state.topic });
  renderRoundChips();
}

/** The three buttons above Play, on Home and on the results. Survival sets its own difficulty. */
export function renderRoundChips() {
  const mode = normalizeMode(state.difficultyMode);
  const type = GAME_TYPES[state.gameType];
  const topic = TOPICS[state.topic];
  const chips = {
    type: { html: type.label, label: `Game: ${type.label}. Change game` },
    mode: { html: MODES[mode].label, dot: modeDot(mode), label: `Difficulty mode: ${MODES[mode].label}. Change difficulty` },
    topic: { html: escapeHtml(topic.short || topic.label), label: `Topic: ${topic.label}. Change topic` },
  };
  document.querySelectorAll(".mode-chip[data-chip]").forEach((chip) => {
    const { html, label, dot = "" } = chips[chip.dataset.chip];
    chip.innerHTML = `${dot}<span class="chip-text">${html}</span>${icon("chevron-down")}`;
    chip.setAttribute("aria-label", label);
    if (chip.dataset.chip === "mode") chip.hidden = state.gameType === GAME_MODE_SURVIVAL;
  });
}

// ---------- choosing a game or a topic ----------

function openTypePicker() {
  byId("type-options").innerHTML = Object.entries(GAME_TYPES).map(([key, type]) => {
    const selected = key === state.gameType;
    return `
      <button type="button" class="difficulty-option${selected ? " is-selected" : ""}" data-type="${key}" role="radio" aria-checked="${selected}">
        <span class="type-option-icon is-${key}" aria-hidden="true">${icon(type.icon)}</span>
        <span class="difficulty-option-text">
          <span class="difficulty-option-name">${type.label}</span>
          <span class="difficulty-option-detail">${type.detail}</span>
        </span>
        <span class="difficulty-option-check" aria-hidden="true">${selected ? "✓" : key === GAME_MODE_PARTY ? icon("next") : ""}</span>
      </button>`;
  }).join("");
  openOverlay("type-sheet", { initialFocus: ".difficulty-option.is-selected" });
}

function openTopicPicker() {
  byId("topic-options").innerHTML = Object.entries(TOPICS).map(([key, topic]) => {
    const selected = key === state.topic;
    return `
      <button type="button" class="topic-option${selected ? " is-selected" : ""}" data-topic="${key}" role="radio" aria-checked="${selected}">
        <span class="topic-option-name">${escapeHtml(topic.label)}</span>
        <span class="topic-option-detail">${escapeHtml(topic.detail)}</span>
      </button>`;
  }).join("");
  openOverlay("topic-sheet", { initialFocus: ".topic-option.is-selected" });
}

// ---------- Party ----------

const party = { chosen: new Set(), guests: [], perPlayer: PARTY.defaultLength };
let startParty = () => {};

const partyPeople = () => [
  ...listPlayers().map(({ id, profile }) => {
    const { name, avatarId } = id === getActivePlayerId() ? state.profile : profile;
    return { key: id, name, avatar: getAvatar(avatarId) };
  }),
  ...party.guests.map((guest) => ({ ...guest, guest: true })),
];
const chosenPeople = () => partyPeople().filter((person) => party.chosen.has(person.key));

function renderParty(message = "") {
  const count = chosenPeople().length;
  const full = count >= PARTY.maxPlayers;
  const ready = count >= PARTY.minPlayers;
  byId("party-content").innerHTML = `
    <section class="mp-card">
      <h3>Who's in?</h3>
      <p class="mp-hint">Pick ${PARTY.minPlayers} to ${PARTY.maxPlayers} players. You'll pass this device around and take turns.</p>
      <div class="party-people" role="group" aria-label="Players">
        ${partyPeople().map((person) => {
          const on = party.chosen.has(person.key);
          return `<button type="button" class="party-person${on ? " is-on" : ""}" data-person="${escapeHtml(person.key)}" aria-pressed="${on}"${!on && full ? " disabled" : ""}>
            <span class="party-avatar" aria-hidden="true">${avatarHtml(person.avatar)}</span>
            <span class="party-name">${escapeHtml(person.name)}</span>
            <span class="party-check" aria-hidden="true">${on ? icon("check") : ""}</span>
          </button>`;
        }).join("")}
      </div>
      <form id="party-guest-form" class="party-guest" novalidate>
        <input id="party-guest-input" type="text" maxlength="${PLAYER_NAME.max}" autocomplete="off" placeholder="Guest's name" aria-label="Guest's name" aria-describedby="party-message"${full ? " disabled" : ""}>
        <button type="submit" class="party-add"${full ? " disabled" : ""}>Add guest</button>
      </form>
      <p id="party-message" class="field-error" aria-live="polite">${escapeHtml(message)}</p>
    </section>
    <section class="mp-card">
      <fieldset class="mp-field"><legend>Questions each</legend><div class="mp-seg">
        ${PARTY.lengths.map((n) => `<button type="button" class="mp-seg-btn${n === party.perPlayer ? " active" : ""}" data-length="${n}" aria-pressed="${n === party.perPlayer}">${n}</button>`).join("")}
      </div></fieldset>
      <p class="party-about">${modeDot(normalizeMode(state.difficultyMode))}${MODES[normalizeMode(state.difficultyMode)].label} · ${escapeHtml(TOPICS[state.topic].label)}</p>
      <button type="button" id="party-start" class="mp-primary"${ready ? "" : " disabled"}>${ready ? "Start party" : "Pick at least 2 players"}</button>
    </section>`;
}

export function openParty() {
  if (!party.chosen.size) party.chosen.add(getActivePlayerId());
  // Someone may have been deleted since the last party.
  const known = new Set(partyPeople().map((person) => person.key));
  party.chosen.forEach((key) => { if (!known.has(key)) party.chosen.delete(key); });
  renderParty();
  openOverlay("party-page", { initialFocus: "#party-title" });
}

function addGuest() {
  const input = byId("party-guest-input");
  const name = sanitizePlayerName(input.value);
  if (!name) { renderParty(`Names need ${PLAYER_NAME.min} to ${PLAYER_NAME.max} letters.`); byId("party-guest-input").focus(); return; }
  if (partyPeople().some((person) => person.name.toLowerCase() === name.toLowerCase())) {
    renderParty(`${name} is already on the list.`);
    return;
  }
  const guestAvatars = ["emoji-smile", "emoji-starstruck", "emoji-sunglow", "emoji-nerd", "emoji-lightbulb", "emoji-hands"];
  const key = `guest-${name.toLowerCase()}`;
  party.guests.push({ key, name, avatar: getAvatar(guestAvatars[party.guests.length % guestAvatars.length]) });
  party.chosen.add(key);
  renderParty();
}

export function initRoundSetup({ onPartyStart }) {
  startParty = onPartyStart;
  document.querySelector('#welcome [data-chip="type"]').addEventListener("click", openTypePicker);
  document.querySelector('#welcome [data-chip="topic"]').addEventListener("click", openTopicPicker);
  byId("type-options").addEventListener("click", (event) => {
    const type = event.target.closest("[data-type]")?.dataset.type;
    if (!type) return;
    closeOverlay("type-sheet");
    if (type === GAME_MODE_PARTY) openParty();
    else choose({ gameType: type });
  });
  byId("topic-options").addEventListener("click", (event) => {
    const topic = event.target.closest("[data-topic]")?.dataset.topic;
    if (!topic) return;
    choose({ topic });
    closeOverlay("topic-sheet");
  });
  byId("party-page").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button || button.disabled) return;
    if (button.dataset.person) {
      const key = button.dataset.person;
      if (!party.chosen.delete(key)) party.chosen.add(key);
      renderParty();
      byId("party-content").querySelector(`[data-person="${CSS.escape(key)}"]`)?.focus();
    } else if (button.dataset.length) {
      party.perPlayer = Number(button.dataset.length);
      renderParty();
    } else if (button.id === "party-start") {
      const players = chosenPeople().map(({ name, avatar }) => ({ name, avatar }));
      closeOverlay("party-page");
      startParty({ players, perPlayer: party.perPlayer });
    }
  });
  byId("party-page").addEventListener("submit", (event) => { event.preventDefault(); addGuest(); });
}

/** Wires the same buttons on the results screen (it's redrawn after each round). */
export function wireSummaryChips(root) {
  renderRoundChips();
  root.querySelector('[data-chip="type"]')?.addEventListener("click", () => { if (!state.celebrationActive) openTypePicker(); });
  root.querySelector('[data-chip="topic"]')?.addEventListener("click", () => { if (!state.celebrationActive) openTopicPicker(); });
}
