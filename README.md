# Fakefill

A Safari Web Extension for local use that fills inputs and forms with fake data. The plan is in [TODO.md](TODO.md).

- **⌘ + double-click** a field: fill that field
- **⌘ + ⇧ + double-click** a field: fill its form
- **Toolbar button**: fill the focused input, its form or the whole page; undo the last fill; pick the generator for the focused field. What the button does is configurable.
- **Right-click a field → Fakefill**: pick a generator (it's remembered for that field), fill the form, page or selected fields, open "Manage field…", undo
- **Keyboard**: ⌃⇧1 to fill the field, ⌃⇧2 the form, ⌃⇧3 the page, ⌃⇧4 to manage the field (if Safari honours extension commands), plus 10 configurable shortcuts in Options → Settings
- **Rules** (Options → Fields): named rules match a field's name/id on any site. Unnamed rules match page URL (or RegEx) + CSS/XPath selector; in CSS, `a >> b` steps into a shadow root.
- **Generators** (Options → Generators): change a default's options or language, replace it with your own JavaScript, add code that runs before/after it, or add custom generators (`Shop/Coupon` nests in the context menu). Code is a function body that returns the value and gets `fakeData`, `faker` and `element`. A field named like a generator uses it.
- **Polish numbers**: PESEL, NIP, REGON, bank account (IBAN, or 26 digits without "PL") and ID card, with correct check digits and in the format the field asks for (placeholder, length, pattern). PESEL agrees with the birth date and the sex of the generated person. The numbers are random, so one can belong to a real person or company.
- **Payment cards**: "Card Number" gives one of the published Visa/Mastercard test numbers, which payment providers accept in test mode only. Expiry date, CVC and cardholder fields are recognised too.
- **Fill on page load** (Options → Settings): fill pages matching a URL list (whitelist or blacklist, prefix with `*` or RegEx), optionally also fields added later.
- **Custom widgets**: ARIA comboboxes (React Select, MUI Select/Autocomplete, Vuetify, Angular Material, Google Forms dropdowns) are opened and an option is clicked; ARIA radio groups and checkboxes are clicked. Multi-selects get 1-3 options, replaced by the next fill. "Manage field" lists a widget's options (it opens the list briefly), and option rules, undo and ⌘ + double-click work as for native fields. Undo can't empty a widget that offers no way to clear it.
- **Datasets** (Options → Datasets): import CSV tables and read them in generator code with `fakeData.getDatasetValue('People', 'email')`; within one fill all columns come from the same row.
- **Interface in English and Polish** (Options → Settings → Interface language; follows Safari's language by default). Separate from the data language.
- **Backup** (Options → Backup): export generators, fields, datasets and settings as JSON; import by merging or overwriting.

### Custom code: `fakeData`

`getGeneratorValue(name)`, `getLastGeneratedValue(name)` (e.g. a confirm field), `getFakeValue(fieldName)`, `fillElement(el)`, `getGeneratorMatchForElement(el)`, `getUniqueSelector(el)`, `triggerInputChangeEvent(el, eventName?)`, `getFillSessionId()`, `getFillSessionType()` (single · form · page · multiple-fields · preview), `getCurrentGeneratorLabel()`, `getDatasetValue(dataset, column)` (column by name or 0-based index). Code must return synchronously. On pages it runs in the extension's isolated world with `new Function`, which the page's CSP doesn't block; the options page's Test button (where eval is forbidden) runs it in the bundled [sval](https://github.com/Siubaak/sval) interpreter.

## Develop

```sh
npm install
npm run build        # -> dist/
npm run watch        # rebuild on change
npm test             # unit tests (vitest + jsdom)
npm run test:e2e     # engine tests in Playwright WebKit (first run: npx playwright install webkit)
npm run typecheck
npm run app          # build, sign and install the macOS app (see below)
npm run fixtures     # serve test-pages/ on http://127.0.0.1:5179 for manual testing (checklist: docs/safari-checklist.md)
```

## Install permanently (macOS)

1. Xcode → Settings → Accounts: add your Apple ID (a free one is enough).
2. `npm run app` builds and signs the app in `xcode/Fakefill`, installs it to `/Applications` and opens it. With several teams, choose one: `FAKEFILL_TEAM=XXXXXXXXXX npm run app`.
3. Turn Fakefill on in Safari → Settings → Extensions and allow it on every website.

Run `npm run app` again after changing the code. The installed app is a different extension to Safari than the temporary one, with its own storage: move your data with Options → Backup, then remove the temporary one.
The Xcode project lists the files of `dist/` one by one; the script stops if a new one is missing from it.

## Load temporarily in Safari

1. Safari → Settings → Advanced → turn on "Show features for web developers".
2. Developer tab → turn on "Allow unsigned extensions".
3. Developer tab → **Add Temporary Extension…** → pick `dist/`. Safari removes it when it quits or after 24 h.
4. Allow Fakefill on websites: click its toolbar button or go to Safari → Settings → Extensions and choose "Always Allow on Every Website". Content scripts don't run until you do.
5. After rebuilding, reload the extension in Safari's Developer settings and reload the page.

## Layout

- `src/content/`: always-loaded content script (focus tracking, double-click triggers, popup bridge)
- `src/engine/`: fill engine (faker generators, heuristics, filler, rules, custom code, undo), injected into a frame on first use
- `src/background/`: injects the engine on request, initialises storage
- `src/popup/`, `src/options/`: toolbar popup and options page; HTML/CSS in `public/`
- `src/shared/`: storage schema, settings, shared types; interface texts: `i18n.ts` (the English text is the key) and `pl.ts`, manifest texts in `public/_locales/`
- `test/unit/`, `test/e2e/`, `test-pages/`: tests and fixture pages
