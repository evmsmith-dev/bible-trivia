// Single source of truth for game rules, labels and tunables.
// UI text (Settings, How to Play) is generated from MODES, so change values here only.

export const QUESTIONS_PER_GAME = 10;

export const CATEGORIES = ["Old Testament", "New Testament", "General"];

// How many questions from each category a round aims for (sums to QUESTIONS_PER_GAME).
export const CATEGORY_TARGETS = { "Old Testament": 4, "New Testament": 4, General: 2 };

export const DIFFICULTY_LABELS = {
  easy: { emoji: "🟢", label: "Easy" },
  medium: { emoji: "🟠", label: "Medium" },
  hard: { emoji: "🔴", label: "Hard" },
};

export const CATEGORY_EMOJIS = { "Old Testament": "📜", "New Testament": "✝️", General: "📖" };

/**
 * Game modes. `mix` controls question selection:
 *  - difficulties: which question difficulties are eligible
 *  - difficultyTargets: how many of each difficulty to aim for
 *  - matrix: guaranteed picks per difficulty and category; the rest is filled by targets
 */
export const MODES = {
  easy: {
    label: "Easy",
    levelWeight: 1, // level points per right answer (Hard and Super Hard climb faster)
    shortLabel: "Easy",
    emoji: "🟢",
    basePoints: 50,
    seconds: 25, // a little longer for younger and newer players
    questionsText: "Easy questions",
    mix: {
      difficulties: ["easy"],
      difficultyTargets: { easy: 10, medium: 0, hard: 0 },
      matrix: { easy: { "Old Testament": 4, "New Testament": 4, General: 2 } },
    },
  },
  medium: {
    label: "Medium",
    levelWeight: 1, // level points per right answer (Hard and Super Hard climb faster)
    shortLabel: "Medium",
    emoji: "🟠",
    basePoints: 100,
    seconds: 20,
    questionsText: "Easy & medium questions",
    mix: {
      difficulties: ["easy", "medium"],
      difficultyTargets: { easy: 5, medium: 5, hard: 0 },
      matrix: {
        easy: { "Old Testament": 2, "New Testament": 1, General: 1 },
        medium: { "Old Testament": 1, "New Testament": 1, General: 1 },
      },
    },
  },
  hard: {
    label: "Hard",
    levelWeight: 2, // level points per right answer (Hard and Super Hard climb faster)
    shortLabel: "Hard",
    emoji: "🔴",
    basePoints: 150,
    seconds: 16,
    questionsText: "Medium & hard questions",
    mix: {
      difficulties: ["medium", "hard"],
      difficultyTargets: { easy: 0, medium: 5, hard: 5 },
      matrix: {
        medium: { "Old Testament": 2, "New Testament": 1, General: 1 },
        hard: { "Old Testament": 1, "New Testament": 1, General: 1 },
      },
    },
  },
  superHard: {
    label: "Super Hard",
    levelWeight: 3, // level points per right answer (Hard and Super Hard climb faster)
    shortLabel: "Super",
    emoji: "⚫",
    basePoints: 250,
    seconds: 14,
    questionsText: "Hard questions only",
    tagline: "Elite Challenge!",
    mix: {
      difficulties: ["hard"],
      difficultyTargets: { easy: 0, medium: 0, hard: 10 },
      matrix: { hard: { "Old Testament": 1, "New Testament": 1, General: 1 } },
    },
  },
};

export const MODE_KEYS = Object.keys(MODES);
export const DEFAULT_MODE = "medium";

export const GAME_MODE_NORMAL = "normal";
export const GAME_MODE_DAILY = "daily";
export const GAME_MODE_PRACTICE = "practice";
export const GAME_MODE_SURVIVAL = "survival";
export const GAME_MODE_BLITZ = "blitz";
export const GAME_MODE_PARTY = "party";

/** The ways to play behind the game button on Home. Party opens its own page to pick players. */
export const GAME_TYPES = {
  [GAME_MODE_NORMAL]: { label: "Classic", icon: "play", detail: "10 questions. Beat your high score." },
  [GAME_MODE_SURVIVAL]: { label: "Survival", icon: "flame", detail: "Keep going until you miss one." },
  [GAME_MODE_BLITZ]: { label: "Blitz", icon: "zap", detail: "10 seconds each. Speed earns points." },
  [GAME_MODE_PARTY]: { label: "Party", icon: "users", detail: "2 to 6 players take turns on this device." },
};

/** Survival: easy questions first, then medium, then hard until the first miss. */
export const SURVIVAL = { easyCount: 5, mediumCount: 7 };

export const BLITZ = { seconds: 10, answerLockMs: 500, autoAdvanceCorrectMs: 1200, autoAdvanceWrongMs: 1900 };

export const PARTY = { minPlayers: 2, maxPlayers: 6, maxGuests: 6, lengths: [3, 5, 10], defaultLength: 5 };

/** What a round can be about. `short` fits the button on Home;
 *  `testament` is its column in the topic list; `books` is the first and last book of a run; see lib/topics.js. */
export const TOPICS = {
  all: { label: "Whole Bible", detail: "Everything" },
  ot: { label: "Old Testament", detail: "Genesis to Malachi", category: "Old Testament", testament: "old" },
  law: { label: "The Law", detail: "Genesis to Deuteronomy", books: ["Genesis", "Deuteronomy"], testament: "old" },
  history: { label: "History", detail: "Joshua to Esther", books: ["Joshua", "Esther"], testament: "old" },
  wisdom: { label: "Poetry & Wisdom", short: "Wisdom", detail: "Job to Song of Solomon", books: ["Job", "Song of Solomon"], testament: "old" },
  prophets: { label: "Prophets", detail: "Isaiah to Malachi", books: ["Isaiah", "Malachi"], testament: "old" },
  nt: { label: "New Testament", detail: "Matthew to Revelation", category: "New Testament", testament: "new" },
  gospels: { label: "Gospels", detail: "Matthew to John", books: ["Matthew", "John"], testament: "new" },
  acts: { label: "Acts", detail: "The early church", books: ["Acts", "Acts"], testament: "new" },
  paul: { label: "Paul's Letters", detail: "Romans to Philemon", books: ["Romans", "Philemon"], testament: "new" },
  otherLetters: { label: "Other Letters & Revelation", short: "Other letters", detail: "Hebrews to Revelation", books: ["Hebrews", "Revelation"], testament: "new" },
  books: { label: "Books of the Bible", short: "Bible books", detail: "Order, stories and writers", tag: "books" },
};

/** 🧭 Explorer: the topics that count (the parts of the Bible, not the whole or a Testament),
 *  and how many right in a Classic or Blitz round on one checks it off. */
export const EXPLORER = { topics: Object.keys(TOPICS).filter((key) => TOPICS[key].books || TOPICS[key].tag), needed: 7 };

/** Practice: replays questions the player got wrong. No timer, points, streak or levels. */
export const PRACTICE = {
  roundSize: 10, // questions per practice round (fewer if the list is shorter)
  maxSaved: 10, // the list keeps only the 10 most recently missed questions, so it stays finishable
  cleanSlateMin: 5, // a round that empties a list of at least this many earns 🧹 Clean Slate
};

export const DAILY = {
  modeVersion: "v1", // changing this changes every future day's question set
  difficultyMode: "medium",
  successPercent: 70,
  baseBonusMultiplier: 0.05, // +5% base points for the rest of the day after passing
  recentLimit: 30,
};

export const STREAK_BONUS_CAP = 10;
export const STREAK_BONUS_TABLE = { 3: 25, 4: 50, 5: 80, 6: 115, 7: 150, 8: 185, 9: 220, 10: 260 };

// Level points needed to reach each level (20 levels). Add new ones at the end: changing the
// numbers already here would move players' current levels.
export const LEVEL_THRESHOLDS = [
  0, 25, 60, 110, 180, 270, 390, 540, 730, 970,
  1270, 1640, 2070, 2560, 3110, 3720, 4390, 5120, 5910, 6760,
];

export const TIMING = {
  countdownSeconds: 3,
  // Answers can't be tapped for this long after a question appears (the timer is already running),
  // so tapping straight through a round without reading doesn't work, and a tap meant for the
  // last question can't land on the next one.
  answerLockMs: 1000,
  autoAdvanceCorrectMs: 2200,
  autoAdvanceWrongMs: 2800,
  feedbackShowMs: 2200,
  // The timer turns yellow, then red, when this share of its time is left.
  timerWarningShare: 0.35,
  timerDangerShare: 0.18,
};

export const MAX_HIGH_SCORES_PER_MODE = 5;

// How many recently shown questions each player remembers. New rounds prefer questions seen
// longest ago. The app actually remembers as many as the whole bank holds (see rememberQuestion),
// so nothing is forgotten and repeated early; this is only the floor for a small bank.
export const RECENT_QUESTION_MEMORY = 500;

export const PLAYER_NAME = { min: 2, max: 15, default: "Player" };

// Online games store an avatar's position in this list, so add new ones at the end
// (database.rules.json allows up to 100).
export const AVATARS = [
  { id: "emoji-smile", type: "emoji", value: "🙂", label: "Smile" },
  { id: "emoji-cool", type: "emoji", value: "😎", label: "Cool" },
  { id: "emoji-nerd", type: "emoji", value: "🤓", label: "Nerd" },
  { id: "emoji-fire", type: "emoji", value: "🔥", label: "Fire" },
  { id: "emoji-starstruck", type: "emoji", value: "🤩", label: "Starstruck" },
  { id: "emoji-sunglow", type: "emoji", value: "🌞", label: "Sunny" },
  { id: "emoji-lightbulb", type: "emoji", value: "💡", label: "Bright Idea" },
  { id: "emoji-hands", type: "emoji", value: "🙌", label: "Praise" },
  ...["dove", "crown", "shield", "star", "olive-branch", "lamb", "fish", "scroll", "ark", "lyre", "lamp", "lion", "rainbow", "mountain", "anchor", "sunflower", "wheat", "boat", "tablets", "grapes", "bread", "cross", "donkey", "camel", "whale", "raven", "sheepdog", "snake"]
    .map((name) => ({
      id: `image-${name}`,
      type: "image",
      value: `icons/avatars/${name}.svg`,
      label: name.split("-").map((word) => word[0].toUpperCase() + word.slice(1)).join(" "),
    })),
];

export const INCORRECT_MESSAGES = ["Not quite!", "Good try!", "Almost!"];

