# The Alchemist

An interactive element-combining web game built with vanilla HTML, CSS, and JavaScript. Combine elements in the Crucible to discover all **56 elements** across **79 recipes**—from **Steam**, **Mud**, and **Lava** all the way to the **Philosopher's Stone**.

## How to Run

### Option 1: Open directly
Double-click `index.html` to play immediately in any modern browser. (Uses `data/fallback-data.js` automatically if the browser restricts `fetch()` on `file://` URLs.)

### Option 2: Local HTTP server (recommended for live JSON loading)
```powershell
cd "The Alchemist"
npx serve .
```
or with Python:
```powershell
cd "The Alchemist"
python -m http.server 8080
```
Then open `http://localhost:8080`.

## Project Structure

- `index.html` — Application shell, Crucible altar, Grimoire inventory shelf, modals.
- `styles.css` — Candlelit apothecary theme, animations, responsive layout.
- `js/app.js` — Crafting engine, recipe lookup, deduplication, `localStorage` persistence, UI rendering, particle FX.
- `js/audio.js` — Lightweight synthesized Web Audio API sound effects.
- `data/elements.json` — Canonical element catalog (56 elements with tiers, categories, icons, colors, descriptions).
- `data/recipes.json` — Canonical crafting recipes (79 unordered combinations with riddle hints).
- `data/fallback-data.js` — Auto-synced `file://` fallback mirroring the JSON files.

## Features Implemented

- **Initial Elements**: Fire, Water, Earth, Air.
- **Order-Independent Recipes**: Ingredient IDs are normalized alphabetically (`[a, b].sort().join("+")`) so `Fire + Water` and `Water + Fire` produce the same result.
- **No Duplicate Inventory Items**: Discovered IDs are tracked via a `Set` and sanitized on load.
- **Invalid & Empty Handling**: Clear feedback for empty slots, unknown IDs, malformed `localStorage` state, and non-matching pairs.
- **Auto-Save Progress**: Discovered elements, recipes, attempt counter, sound, and auto-brew preferences persist in `localStorage`.
- **Extras**: Click or drag-and-drop crafting, self-combinations (`Fire + Fire = Energy`), Auto-brew toggle, Alchemist's Journal (discovered recipes, category mastery, craftable hints), search/filter/sort, keyboard shortcuts (`Enter`/`Space`, `Esc`, `H`, `J`), particle FX, and optional synthesized sound effects.
