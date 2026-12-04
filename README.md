# ColorCraft Studio

**[Try the live demo](https://ryan0nymous.github.io/colorcraft-studio/)**

A browser-based studio for making puzzle-book pages. It brings five editors together in one app,
with a shared project library and PDF and ZIP export, and it runs entirely in the browser:
projects are stored locally in IndexedDB and nothing is uploaded.

![Dashboard](screenshots/dashboard.png)

| Editor | What it makes |
|---|---|
| **Pixel Designer** | Colour-by-number grids, from scratch, from an imported image (with dithering and noise reduction) or from the procedural pattern generator |
| **Vector CBN** | Vector colour-by-number pages such as mandalas and curves |
| **Nonogram** | Nonogram (picross) puzzles, with a line solver that checks each puzzle has a unique solution and rates its difficulty |
| **Pixel Reveal** | Symbol-shading "reveal the picture" puzzles |
| **Chess Tactics** | Chess puzzle workbooks: pull tactics by theme and rating, organise them into chapters, add hints and explanations, and export print-ready PDFs |

![Pixel Designer with a generated pattern](screenshots/pixel-editor.png)

![Chess puzzle editor](screenshots/chess-editor.png)

## How to run it

Use the [live demo](https://ryan0nymous.github.io/colorcraft-studio/), or run it locally with
Node.js 18 or newer:

```bash
npm install
npm run dev       # development server at http://localhost:5173
npm run build     # production build in dist/
npm run preview   # serve the production build
```

The site is deployed to GitHub Pages by [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)
on every push to `main`.

### Chess puzzles

The chess editor can fetch puzzles by theme from the public Lichess API (no key needed; an optional
personal token in Settings raises the rate limit). For bigger books, download the
[Lichess puzzle database](https://database.lichess.org/#puzzles) (`lichess_db_puzzle.csv`) and
import it through the **Local Data Manager** to search it offline. You can also paste any position
as a FEN.

## Project layout

- `index.html`, `editor.html`, `vector-editor.html`, `nonogram-editor.html`,
  `pixel-reveal-editor.html`, `chess-editor.html`: one page per tool (Vite multi-page build)
- `src/js/models`: project types; `src/js/storage`: IndexedDB storage (Dexie)
- `src/js/nonogram`, `src/js/pixelreveal`, `src/js/chess`, `src/js/vector`: per-tool rendering,
  solving and export
- `src/js/export`: PDF and ZIP export
- `test-*.js`: stress tests for the nonogram solver (`node test-validate-50.js`)

## Credits

- Chess puzzles from [Lichess](https://lichess.org): the
  [Lichess puzzle database](https://database.lichess.org/#puzzles) is released under
  **CC0** (public domain), and puzzles are also fetched from the public Lichess API.
- Chess pieces: the *cburnett* set by Colin M.L. Burnett (GPLv2+), loaded from the Lichess CDN.
- Libraries: [chess.js](https://github.com/jhlywa/chess.js), [Dexie](https://dexie.org),
  [jsPDF](https://github.com/parallax/jsPDF), [JSZip](https://stuk.github.io/jszip/),
  [Papa Parse](https://www.papaparse.com), built with [Vite](https://vitejs.dev).
- Font: [Inter](https://rsms.me/inter/) via Google Fonts.

## Licence

© RJ (ryan0nymous). All rights reserved. The code is shared here to read and try; no licence to
reuse it is granted. Third-party components keep their own licences, listed above.
