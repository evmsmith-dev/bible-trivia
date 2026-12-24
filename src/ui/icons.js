// Line icons for buttons, drawn from the sprite at the top of index.html (Lucide, ISC
// license). They take the button's text color and scale with its font size.
export const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;

/** A small colored dot for a difficulty (easy, medium, hard, superhard). */
export const modeDot = (mode) => `<span class="mode-dot is-${mode}" aria-hidden="true"></span>`;

/** The icon for a question category. */
const CATEGORY_ICONS = { "Old Testament": "scroll", "New Testament": "cross", General: "book" };
export const categoryIcon = (category) => (CATEGORY_ICONS[category] ? icon(CATEGORY_ICONS[category]) : "");

/** A numbered circle for a place in a list: gold, silver and bronze for the top three. */
export const rankBadge = (rank) => `<span class="rank-badge${rank <= 3 ? ` is-${rank}` : ""}" aria-hidden="true">${rank}</span>`;
