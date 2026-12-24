// Topics: which questions a round can draw from. Most topics are a run of Bible books, worked
// out from each question's reference; "Books of the Bible" uses the "books" tag in the data.
import { TOPICS } from "../config.js";

export const BIBLE_BOOKS = [
  "Genesis", "Exodus", "Leviticus", "Numbers", "Deuteronomy", "Joshua", "Judges", "Ruth", "1 Samuel", "2 Samuel",
  "1 Kings", "2 Kings", "1 Chronicles", "2 Chronicles", "Ezra", "Nehemiah", "Esther", "Job", "Psalms", "Proverbs",
  "Ecclesiastes", "Song of Solomon", "Isaiah", "Jeremiah", "Lamentations", "Ezekiel", "Daniel", "Hosea", "Joel", "Amos",
  "Obadiah", "Jonah", "Micah", "Nahum", "Habakkuk", "Zephaniah", "Haggai", "Zechariah", "Malachi",
  "Matthew", "Mark", "Luke", "John", "Acts", "Romans", "1 Corinthians", "2 Corinthians", "Galatians", "Ephesians",
  "Philippians", "Colossians", "1 Thessalonians", "2 Thessalonians", "1 Timothy", "2 Timothy", "Titus", "Philemon",
  "Hebrews", "James", "1 Peter", "2 Peter", "1 John", "2 John", "3 John", "Jude", "Revelation",
];
const OTHER_NAMES = { Psalm: "Psalms", "Song of Songs": "Song of Solomon" };
const bookIndex = new Map(BIBLE_BOOKS.map((book, index) => [book, index]));

/** The book a reference starts with ("Psalm 23:1; John 10:11" → "Psalms"), or null. */
export function bookOf(ref) {
  const match = /^((?:[123] )?[A-Za-z ]+?)(?:\s+\d.*)?$/.exec(String(ref || "").split(/[;,]/)[0].trim());
  if (!match) return null;
  const name = OTHER_NAMES[match[1]] || match[1];
  return bookIndex.has(name) ? name : null;
}

export const normalizeTopic = (key) => (Object.hasOwn(TOPICS, key) ? key : "all");

export function matchesTopic(question, key) {
  const topic = TOPICS[normalizeTopic(key)];
  if (topic.category) return question.category === topic.category;
  if (topic.tag) return Boolean(question.tags?.includes(topic.tag));
  if (topic.books) {
    const index = bookIndex.get(bookOf(question.ref));
    return index !== undefined && index >= bookIndex.get(topic.books[0]) && index <= bookIndex.get(topic.books[1]);
  }
  return true;
}

export const questionsForTopic = (questions, key) => (normalizeTopic(key) === "all"
  ? questions : questions.filter((question) => matchesTopic(question, key)));
