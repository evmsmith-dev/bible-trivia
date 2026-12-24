// The inside of an answer button: a circled letter, then the answer. Screen readers hear
// "A, 10" rather than the letter circle on its own.
import { escapeHtml } from "../lib/utils.js";

export function optionContent(letter, text) {
  return `<span class="option-letter" aria-hidden="true">${letter}</span>`
    + `<span class="visually-hidden">${letter}, </span><span class="option-text">${escapeHtml(text)}</span>`;
}
