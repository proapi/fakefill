# Fakefill

A Safari Web Extension for local use that fills inputs and forms with fake data. The plan is in [TODO.md](TODO.md).

- **⌘ + double-click** a field: fill that field
- **⌘ + ⇧ + double-click** a field: fill its form
- **Toolbar button**: fill the focused input, its form or the whole page; undo the last fill; pick the generator for the focused field. What the button does is configurable.
- **Right-click a field → Fakefill**: pick a generator (it's remembered for that field), fill the form, page or selected fields, open "Manage field…", undo
- **Keyboard**: ⌃⇧1 to fill the field, ⌃⇧2 the form, ⌃⇧3 the page, ⌃⇧4 to manage the field (if Safari honours extension commands), plus 10 configurable shortcuts in Options → Settings
- **Rules** (Options → Fields): named rules match a field's name/id on any site. Unnamed rules match page URL (or RegEx) + CSS/XPath selector; in CSS, `a >> b` steps into a shadow root.

## Develop

```sh
npm install
npm run build        # -> dist/
npm run watch        # rebuild on change
npm test             # unit tests (vitest + jsdom)
npm run test:e2e     # engine tests in Playwright WebKit (first run: npx playwright install webkit)
npm run typecheck
npm run fixtures     # serve test-pages/ on http://127.0.0.1:5179 for manual testing
```

## Load in Safari

1. Safari → Settings → Advanced → turn on "Show features for web developers".
2. Developer tab → turn on "Allow unsigned extensions".
3. Developer tab → **Add Temporary Extension…** → pick `dist/`. Safari removes it when it quits or after 24 h.
4. Allow Fakefill on websites: click its toolbar button or go to Safari → Settings → Extensions and choose "Always Allow on Every Website". Content scripts don't run until you do.
5. After rebuilding, reload the extension in Safari's Developer settings and reload the page.

## Layout

- `src/content/`: always-loaded content script (focus tracking, double-click triggers, popup bridge)
- `src/engine/`: fill engine (faker generators, heuristics, filler, undo), injected into a frame on first use
- `src/background/`: injects the engine on request, initialises storage
- `src/popup/`, `src/options/`: toolbar popup and options page; HTML/CSS in `public/`
- `src/shared/`: storage schema, settings, shared types
- `test/unit/`, `test/e2e/`, `test-pages/`: tests and fixture pages
