# Development

```sh
npm install
npm run build        # the extension, into dist/
npm run watch        # the same, rebuilding on change
npm run typecheck
npm test             # unit tests (Vitest, jsdom)
npm run test:e2e     # browser tests (Playwright WebKit; once: npx playwright install webkit)
npm run fixtures     # practice pages on http://127.0.0.1:5179
npm run app          # build, sign and install the macOS app
npm run icons        # redraw public/icons/
```

While working on the extension, load `dist/` as a temporary extension (see the [README](../README.md#temporarily-without-xcode)). After a build, reload it in Safari's Developer settings and reload the page.

## How it is put together

| Folder | What it holds |
|---|---|
| `src/content/` | The script on every page, kept small. Tracks focus and right-clicks, handles double-clicks and shortcuts. |
| `src/engine/` | The fill engine: recognition, generators, rules, custom code, widgets, undo, the Manage field dialog. |
| `src/background/` | Builds the context menu and loads the engine into a frame on request. |
| `src/popup/`, `src/options/` | The toolbar popup and the options page. Their HTML and CSS are in `public/`. |
| `src/shared/` | Storage schema, settings, rules, the list of generators, interface texts. No Faker in here, so every bundle can use it. |
| `public/` | The manifest, icons, pages and the manifest's translations. |
| `test/`, `test-pages/` | Tests and the pages they run on. |
| `xcode/Fakefill/` | The macOS app that carries the extension. It refers to the files in `dist/`. |

A fill goes like this:

1. The content script sees the trigger and asks the background page for the engine, which is about 700 KB with Faker in it. It is injected into that frame once.
2. `collect.ts` gathers the fields, including those in open shadow roots and `srcdoc` frames.
3. `rules.ts` looks for a rule for each field. Without one, `heuristics.ts` picks a generator.
4. A `FillSession` (`session.ts`) makes the values. It holds one identity and remembers the values that must repeat.
5. `filler.ts` adapts each value to the field and sets it through the native setter, with the events React and Vue listen for. `widgets.ts` works custom dropdowns the way a user would: open, click an option, close.
6. `undo.ts` keeps the earlier values.

## Safari quirks

These shaped the code and are worth knowing before changing it.

- **Eval.** `new Function` works in a content script's isolated world, whatever the page's CSP. Extension pages refuse it, even with `unsafe-eval` or a sandboxed page. So custom code runs natively on pages and in the sval interpreter on the options page.
- **`about:srcdoc` frames.** Safari runs content scripts there but refuses `scripting.executeScript` and shows no extension menu, because no host permission matches the URL. The parent frame's content script handles these frames instead.
- **Doubled menu.** Safari shows the extension's submenu twice on text fields. The extension creates it once.
- **Background page.** It isn't persistent and Safari can drop the menu while it sleeps, so the menu is rebuilt each time it wakes.
- **Menu clicks** can arrive without a frame id. They are then sent to every frame, and the one that was right-clicked last acts.
- **Language.** `i18n.getUILanguage()` can return the region's language rather than Safari's, so the interface language is read from which `_locales` folder Safari chose.
- **Pointer events.** Cancelling `pointerdown` also cancels the mouse events after it. The ⌘ + double-click code for widgets stops it from spreading instead.

## Common changes

### Better recognition of a field

Add the keyword to `RULES` in `src/engine/heuristics.ts`. The first match wins, so specific rules go before general ones. Texts are compared in lower case and without diacritics. Add a case to `test/unit/heuristics.test.ts`.

### A new default generator

1. Add it to `DEFAULT_GENERATORS` in `src/shared/generators-list.ts`. Its English label is also its name in custom code, so it can't change later.
2. Generate the value in `generate()` in `src/engine/generators.ts`. If it should repeat within one fill, add it to `STABLE`.
3. Add recognition rules, the Polish label and tests.

### Interface texts

The English text in the code is the key: `t('Fill form')`. Its translation goes into `src/shared/pl.ts`; TypeScript reports a missing one. Texts in HTML files need a `data-t` attribute, and texts in the manifest go into `public/_locales/`.

A new interface language needs a file like `pl.ts`, a `_locales` folder, and an entry in `src/shared/i18n.ts` and in the language setting in `src/options/options.ts`. A new data language needs a Faker locale in `src/engine/generators.ts` and an entry in `Locale` in `src/shared/storage.ts`.

### The engine's version

When you change the engine, raise `version` in `src/engine/index.ts`, in both places. A newer engine then replaces an older one in pages that are still open after an update.

### Stored data

Settings and rules are stored under one key with a version number. When you change their shape, update `migrate()` in `src/shared/storage.ts`, so existing data and old backups still load.

## Testing

Playwright can't load Safari extensions. The browser tests put the built engine, content script and options page into ordinary pages with a stand-in for the extension API. What they can't cover is in the [manual Safari checklist](safari-checklist.md): go through the parts you touched before a release.

## The macOS app

`npm run app` (`scripts/app.mjs`) builds the extension, finds your signing team, builds the Xcode project and installs the result.

| Option | Effect |
|---|---|
| `npm run app -- --no-install` | Only build, into `build/` |
| `npm run app -- --unsigned` | Build without a team. Safari then needs "Allow unsigned extensions". |
| `FAKEFILL_TEAM=XXXXXXXXXX` | Choose between several teams |
| `FAKEFILL_APP_DIR=~/Applications` | Install somewhere else |

- The app's version comes from `public/manifest.json`.
- The Xcode project lists the files of `dist/` one by one. The script stops if a new one is missing from it.
- The project was made with Xcode 27. If your Xcode can't open it, generate a new one with `xcrun safari-web-extension-converter dist --macos-only`.
- To distribute a build under your own name, change the bundle identifiers from `local.fakefill.Fakefill` first.
