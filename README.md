# Sudoku

A clean, distraction-free **dark-mode Sudoku web application** built with pure HTML, CSS, and vanilla JavaScript — zero frameworks, zero dependencies, and no backend required.

## Feature Highlights

### 5 Difficulty Tiers
- **Flash** (44–50 clues) — quick warm-up
- **Easy** (36–42 clues) — singles only
- **Medium** (30–35 clues) — hidden singles & locked candidates
- **Hard** (25–29 clues) — pairs & intersections
- **Evil** (22–26 clues) — advanced strategies & chains

Every generated puzzle is verified by a fast bitmask solver to guarantee a **unique solution**.

### Gameplay & Input
- **Cell-First & Digit-First Modes** — switch anytime with a single button or `M`.
- **Symmetric Quick Action (Digit-First Mode)**:
  - **Desktop**: single-click performs the active mode (Notes or Digit); **double-click** or **`Shift+Click`** performs the opposite action with clean single-step undo.
  - **Mobile**: single-tap performs the active mode; **short long-press** (~260ms) performs the opposite action with tactile/visual feedback.
- **Pencil Marks & Auto-Fill Candidates** — toggle notes manually, auto-fill all valid candidates in one click, and auto-remove peer notes when placing a digit.
- **Unlimited Undo / Redo** — full move history including notes and auto-removed peer candidates.
- **Smart Hints** — explains the next logical step (Naked Single, Hidden Single, or mistake detection) and highlights the relevant cells before applying.

### Advanced Solving Tools
- **Chains & Candidate Coloring** — interactive SVG overlay for drawing **Strong** (solid) and **Weak** (dashed) links, auto-alternating inference chains (AIC), and two-color candidate highlighting (Color A / Color B).
- **Custom Puzzle Editor** — enter puzzles manually or import/export 81-character Sudoku strings, with live uniqueness validation before playing.

### Dark Mode & Usability
- **Eye-friendly Dark UI** with alternating 3×3 box shading, high-contrast light-green matching digit/note highlights, and responsive full-cell digit scaling for mobile and desktop.
- **Customizable Settings** — Error Highlighting (`Check Solution`, `Conflicts Only`, or `Off`), peer/same-digit highlighting, remaining digit counts, and timer visibility.
- **Local Persistence & Statistics** — auto-saves in-progress games and tracks win rate, best time, average time, and streaks per difficulty in `localStorage`.

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `1`–`9` | Enter digit (or select active digit in Digit-First mode) |
| `Shift` + `1`–`9` | Toggle candidate note |
| Arrow keys | Move cell selection |
| `Del` / `Backspace` / Right-click | Erase cell |
| `N` | Toggle Notes mode |
| `M` | Switch Cell-First / Digit-First |
| `C` | Toggle Chains & Coloring mode |
| `H` | Smart Hint |
| `Ctrl+Z` / `U` | Undo |
| `Ctrl+Y` | Redo |
| `Space` | Pause / Resume |

## Project Structure

```text
.
├── index.html       # App layout, controls, and modals
├── css/
│   └── style.css    # Dark-mode theme, responsive grid, and Chains SVG styles
└── js/
    ├── sudoku.js    # Bitmask solver, difficulty-rated generator, and Smart Hint engine
    ├── chains.js    # SVG overlay for Strong/Weak links and candidate coloring
    ├── storage.js   # localStorage persistence for game state, settings, and stats
    └── app.js       # UI controller, gestures, keyboard shortcuts, and editor
```

## Running Locally

Open `index.html` directly in any modern browser, or serve the directory with any static HTTP server:

```bash
python3 -m http.server 8080
```

Then visit `http://localhost:8080`.
