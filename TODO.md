# Safari Fake Data — implementation plan

A Safari Web Extension for local use that does what **Fake Data – A form filler you won't hate** (Hater Apps, fakedata.pro) does in Chrome. It recognises inputs and textareas and fills them with fake data.
The goal is the same behaviour, built from scratch: our own code, name and icon.

Reference docs: https://docs.fakedata.pro/ (behaviour spec, summarised below).

---

## 0. Reference behaviour (what "1:1" means)

### Triggers
| Action | macOS default |
|---|---|
| Fill single input | **Cmd + double-click** on the input |
| Fill entire form | **Cmd + Shift + double-click** on an input |
| Toolbar icon | opens a popup by default (configurable, see below) |
| Context menu | "Fake Data" submenu on editable elements |
| Keyboard commands | fill active field / active form / entire page, manage active field, plus 10 configurable "custom shortcut" slots |

- **Popup buttons**: "Fill entire page" is always shown. "Fill input" appears if an input was focused before the popup opened. "Fill form" appears if that input is inside a `<form>`. The popup can also change the generator for the focused field.
- **Icon action setting** (pick one): show popup · open options · fill active input · fill active form (falls back to the input if it is not in a form) · fill entire page.
- **Context menu**:
  - one item per generator; a `/` in a custom generator name makes a nested submenu
  - "Fill entire form", or "Fill entire page" when the element is not inside a `<form>`
  - "Fill X selected fields", when there is a text selection that covers inputs
  - "Manage Field"
  - "Undo fill" / "Undo fill for entire form"
- Choosing a generator from the context menu **remembers it** for that field ("autolearn").

### Field matching
- **Named fields**: a rule matches when the element's `id` or `name` equals the rule name. Generator names act as named rules too, so a generator called "email" matches `name="email"`.
- **Unnamed fields**: the element has no id or name. Stored as a page URL plus a unique CSS selector. The URL can be swapped for a RegEx so the rule matches across pages or sites. Optionally an **XPath** selector, checked with a "Validate" button. Overlapping rules get a **priority** order.
- **Option fields**: selects, radios and checkboxes, using the same URL + selector scheme.
- If no rule matches, fall back to **automatic recognition**: heuristics on input `type`, `autocomplete`, `name`/`id`, `placeholder`, `<label>`, `aria-label`, nearby text.
- Developer option: ignore fields with `autocomplete="off"`.
- A field can be set to **Static Text** or **Ignore Field**. Ignored fields are skipped by form and page fills.

### Generators
- **20 defaults**: Full Name, First Name, Last Name, Username, Email, Password, Phone, Job Title, Company, Address, City, Country, State, Zip, Words, Sentence, Paragraph, Text, Date & time, Number.
- Defaults cannot be renamed or deleted, but each one can be overridden with "Custom Code".
- Per-generator options: language/locale, password length and memorable mode, phone format, word count, sentences per paragraph, paragraphs per text, date range and format, number range, static text, code to run before and after.
- **Custom generators**: a name plus JavaScript that returns a string. They can be reordered by drag-and-drop.
- Custom code gets a `fakeData` API:
  - `getGeneratorValue(name)`, `getLastGeneratedValue(name)` (for example a "confirm password" field that copies the password), `getFakeValue(fieldName)`
  - `fillElement(el)`, `getGeneratorMatchForElement(el)`, `getUniqueSelector(el)`
  - `triggerInputChangeEvent(el, evt)`, `getFillSessionId()`, `getFillSessionType()` (single | form | page | multiple-fields | preview)
  - `getDatasetValue(dataset, column)`, `getCurrentGeneratorLabel()`

### Settings
- **Page load action**: "Fill all fields on page". "Monitor DOM changes" also fills fields added later; it ignores fields that are only hidden with CSS. A URL **blacklist or whitelist**, with optional RegEx per entry.
- Show or hide the context menu. Change the two main double-click shortcuts.
- **Backup & Restore**: choose what to export or import (generators, fields, settings) and overwrite options.
- **Undo**: restores values from before the last fill, for a single field or the whole form. Covers inputs, selects, checkboxes and radios.

### Out of scope (the original's paid cloud "Ultra" tier)
Disposable email inboxes, real addresses, SMS receiving, cloud places.
Possible later: datasets (CSV import instead of Google Sheets) and integrations for custom widgets (React Select, MUI, Vuetify, Angular Material).

---

## Milestones
Build in this order. Each milestone is usable on its own; tasks below are tagged with the milestone they belong to.
- **M1 — usable filler**: Cmd / Cmd+Shift + double-click fill, popup fill buttons, the 20 defaults with their default options, heuristics + type fallback, one consistent identity per fill session, undo.
- **M2 — rules**: named, unnamed and option rules, autolearn, context menu, Manage Field, popup generator picker, Fields tab, keyboard shortcuts, icon action setting.
- **M3 — power features**: custom code + the `fakeData` API, per-generator options UI, fill on page load + DOM monitoring, backup & restore.

The custom-JS spike is the riskiest one. Run it whenever convenient, but it must not block M1.

---

## 1. Setup and Safari spikes (do these first, they decide the architecture)
- [x] `git init`.
- [x] **[M1]** Pick the extension name: **Fakefill**. (Bundle ID is decided at the permanent-install step.) (`<reverse-domain>.<name>`). Both are needed for the manifest, the icon and the converter step.
- [x] **[M1]** Choose the stack:
  - **TypeScript + Vite** (or esbuild)
  - `@faker-js/faker`, importing only the needed locales (`@faker-js/faker/locale/pl`, `@faker-js/faker/locale/en`), not the full package
  - `vitest` + `jsdom` for unit tests
  - Playwright (WebKit) for fixture tests (see section 7)
- [x] **[M1]** Layout:
  - `src/background/`
  - `src/content/` (small, always-loaded listener)
  - `src/engine/` (matcher, filler, generators; injected on demand, see section 3)
  - `src/popup/`
  - `src/options/`
  - `src/shared/` (generator definitions, matching rules, storage schema)
  - `public/manifest.json`
  - `test-pages/`
- [x] **[M1]** Minimal `manifest.json`:
  - MV3, `permissions: [storage, contextMenus, scripting]` (`activeTab` adds nothing when `<all_urls>` is already in host permissions)
  - `host_permissions: ["<all_urls>"]`
  - a small content script on `<all_urls>` with `all_frames: true`
  - background: try a non-persistent `background.scripts` page first (Safari supports it in MV3 and it is simpler than a service worker); fall back to `background.service_worker`
- [x] **[M1]** Load it in Safari: Settings → Advanced → "Show features for web developers". Then Developer tab → "Allow unsigned extensions" → **Add Temporary Extension…** and pick `dist/`. It is removed when Safari quits or after 24 h.
- [x] **[M1]** Grant site access: Safari runs no content scripts until the extension is allowed on the site. Choose "Always Allow on Every Website" in the extension's permission prompt, or in Safari → Settings → Extensions.
- [x] **[M1] Spike: lazy engine injection.** Works in Safari: background `ensureEngine` message + popup injects directly. Check that `scripting.executeScript({target: {tabId, frameIds}, files: [...]})` injects the engine into the right frame quickly enough on the first Cmd+double-click. If it is too slow, put the matcher and filler in the content script but keep faker out of it (generate values in the background via messaging).
- [x] **[M3] Spike: running custom JS.** Result (checked in a WKWebExtension harness, Safari's extension engine): `new Function` works in the content-script isolated world, even on a page with `script-src 'self'`. Extension pages (options, background) refuse eval, also with an `unsafe-eval` CSP or a `sandbox` page. So code runs with `new Function` in the engine, and in the bundled `sval` interpreter on the options page (and as the engine's fallback if eval is ever blocked). MV3 forbids `eval` in extension pages. Options considered:
  - (a) a manifest `sandbox` page in an iframe, using postMessage (this is what the original does on MV3)
  - (b) `scripting.executeScript({world: "MAIN"})` with injected code. Caveats: a page CSP without `unsafe-eval` blocks it on stricter sites, and page scripts can see the code and the `fakeData` API (acceptable for local use).
  - (c) a JS interpreter running inside the extension, e.g. `sval`, or QuickJS compiled to WASM (MV3 allows `wasm-unsafe-eval`). Works whatever the page CSP is; the `fakeData` API is bridged into the interpreter.
  - (d) MV2 with a background page and `unsafe-eval` CSP. Safari still supports MV2, which is fine for local use.
  - Write down which one works in Safari.
- [x] **[M2] Spike: `commands`.** (Implemented: ⌃⇧1–4 in the manifest + 10 `keydown` slots. ⌃⇧1–4 verified in Safari.) Manifest `commands` are static, so they can only cover the 4 fixed commands (fill active field / form / page, manage active field). Check whether Safari honours `commands` and `suggested_key`; Safari has no shortcut editor page like chrome://extensions/shortcuts. The 10 configurable custom shortcut slots always use a `keydown` listener in the content script, configured in the options page. If `commands` don't work, the 4 fixed commands move to that listener too.
- [x] **[M2] Spike: context menu.** (Implemented with a static menu: "Fill entire form" and "Fill entire page" are both always shown. Clicks without a `frameId` go to every frame, and the frame right-clicked in the last 15 s acts. Safari shows the menu: on the page background once, on text fields twice with identical submenus. WebKit adds it once, so Safari seems to add the second copy itself; we can't remove it from the extension side. No menu inside `srcdoc` iframes: Safari only adds extension items in frames whose URL the extension has host permission for, and `about:srcdoc` matches none. In `srcdoc`/`about:blank` frames the content script does run, but `scripting.executeScript` refuses to inject the engine there (same permission check), so nothing worked. The parent frame's content script now handles same-origin `about:` frames: it listens to their events, form/page/focus lookups descend into them, and the frame's own content script stands down. Checked in a WKWebExtension harness (Safari's extension engine), not only Playwright. Item clicks and autolearn verified in Safari, in the top frame and in same-origin iframes.) Check that `contexts: ["editable"]`, nested submenus, rebuilding the menu after generators change, and finding the right-clicked element (track it from `contextmenu` in the content script) all work in Safari.
- [x] **[M1] Spike: double-click.** Works in Safari (`src/content/index.ts`). Cmd+double-click on an input. Confirm that `preventDefault` stops word selection and that the Cmd+click link behaviour does not interfere.
- [x] Permanent install: Xcode project in `xcode/Fakefill` (made with `safari-web-extension-converter`, references `dist/`), built, signed and installed by `npm run app` (`scripts/app.mjs`). Installed in /Applications and enabled in Safari.

## 2. Core engine (`src/engine` + `src/shared`)
- [x] **[M1]** Storage schema with a version number and migrations from day one: `generators[]`, `fields{named, unnamed, option}`, `settings`. Use `browser.storage.local`.
- [x] **[M1]** The 20 default generators on top of faker, each with its options (locale, length, format, ranges…). The options UI comes in M3; M1 uses the defaults.
- [x] Generator registry: defaults **[M1]** ✅, Static Text and Ignore Field **[M2]** ✅, custom-code overrides and custom generators with order and `/` nesting **[M3]** ✅
- [x] **[M1]** Fill session:
  - id, type (single | form | page | multiple-fields | preview)
  - **one consistent identity per session**: generate first and last name first, then derive Full Name, Email and Username (optionally the company domain) from them, so a filled form looks like one person
  - a cache of the last generated value per generator, so password and confirm-password match
- [x] Field matcher, in priority order:
  1. Unnamed rules (URL or RegEx + CSS or XPath, by priority) **[M2]** ✅
  2. Named rules (id/name equals the rule name, including generator names) **[M2]** ✅
  3. Heuristics **[M1]** ✅
  4. Fallback by type: text → Words, textarea → Paragraph, email, tel, number, date, url, password… **[M1]** ✅

  A matched rule points to a generator, Static Text or Ignore Field. Static and Ignore are values a rule can have, not a separate tier.
- [x] **[M1]** Heuristic dictionary: EN + PL keywords (imie/first, nazwisko/last, ulica/street, kod/zip, miasto/city, telefon/phone, firma/company, …) and `autocomplete` tokens.
- [x] **[M1]** Element filler (optional keydown/keyup: Settings → Key events):
  - set the value through the native `value` setter so React and Vue notice
  - fire `focus`, `keydown`/`keyup` (optional), `input`, `change`, `blur`
  - respect `maxlength`, `min`/`max`/`step`, `pattern` (best effort), `readonly`/`disabled`
  - support `contenteditable`
- [x] **[M1]** Option fields: select (a random non-placeholder option), radio group (pick one), checkbox (random, or a rule).
- [x] **[M2]** Unique CSS selector generator and an XPath evaluator. CSS selectors use ` >> ` to step into shadow roots.
- [x] **[M1]** Undo stack: snapshot the values before each fill session and restore them for one field or the whole form.
- [x] **[M3]** `fakeData` API exposed to custom code, using the mechanism chosen in the step 1 spike. (`getDatasetValue` reads Options → Datasets.)

## 3. Content script
- [x] **[M1]** Keep it small: it runs in every frame of every page. It only tracks the last focused input and the last right-clicked element, listens for double-clicks and shortcut keys, and answers messages from the background and popup. The engine (matcher, filler, generators) is injected into the frame on first use (see the spike in section 1).
- [x] **[M1]** Double-click handlers: Cmd = fill one field, Cmd+Shift = fill the form. The modifiers come from settings.
- [x] Fill scopes:
  - single **[M1]** ✅
  - form **[M1]** ✅: use `el.form`, so inputs linked with `form="id"` outside the `<form>` element count too; the input alone if `el.form` is null
  - page **[M1]** ✅: all visible, enabled, non-ignored fields; decide visibility with `el.checkVisibility()`
  - selected fields **[M2]** ✅: inputs inside the current selection range
- [x] **[M1]** Shadow DOM: traverse open shadow roots (web components) when collecting fields for form and page fills, and when resolving the focused element (`document.activeElement` → `shadowRoot.activeElement`).
- [x] **[M3]** Fill on page load, with a `MutationObserver` for fields added later, limited by the URL blacklist/whitelist (+RegEx). On matching URLs the engine is injected at load.
- [x] **[M2]** In-page "Manage Field" dialog (a shadow-DOM overlay) to choose the generator, static text, ignore, CSS/XPath selector editing with Validate, and save as unnamed field.
- [x] **[M1]** Iframes: `all_frames`, route messages and engine injection to the right frame.

## 4. Background
- [x] **[M2]** Build the context menu from storage and rebuild it when it changes. Include generator items (nested), fill form or page, fill selected fields, Manage Field, Undo fill, Undo form.
- [x] **[M2]** Clicking a generator in the menu fills the field **and** saves a named rule (or an unnamed rule if the element has no id or name). This is autolearn.
- [x] **[M2]** Icon action, per the setting: popup, options, fill input, fill form, or fill page. Switch between `action.setPopup` and `action.onClicked`. (M1 always shows the popup.)
- [x] **[M2]** Keyboard commands: the 4 fixed commands (fill active field, fill active form, fill page, manage active field) through manifest `commands` if the spike passes, otherwise through the content-script `keydown` listener. The 10 custom shortcut slots (options page, manage field, fill field/form/page, fill with a specific generator) always go through the `keydown` listener.

## 5. Popup
- [x] **[M1]** Buttons "Fill input" / "Fill form" / "Fill entire page", shown according to focus state.
- [x] **[M2]** Generator picker for the focused field, which saves the rule.
- [x] **[M1]** Link to the options page (minimal options page: data language, skip `autocomplete=off`).

## 6. Options page
- [x] **[M3] Generators**: list the defaults (with option controls and a "Custom Code" override) and the custom ones (add, edit, delete, drag to reorder, `/` nesting). Include a code editor (CodeMirror, or a plain textarea at first) and a "Test" button that shows a preview value. (Plain textarea with Tab indent; ↑/↓ buttons next to drag and drop.)
- [x] **[M2] Fields**: tables of named, unnamed and option rules. Edit the generator, selector, URL/RegEx and priority; delete rules. Rules are created only from the page side, as in the original.
- [x] **Settings**:
  - icon action **[M2]** ✅
  - main shortcuts (double-click combos) **[M2]** ✅
  - custom shortcut slots **[M2]** ✅
  - context menu on/off **[M2]** ✅
  - fill on page load + monitor DOM + URL list **[M3]** ✅
  - developer: ignore `autocomplete=off` **[M2]** ✅
  - default locale **[M2]** ✅
- [x] **[M3] Backup & Restore**: JSON export with checkboxes for sections, and import with overwrite or merge per section. (Settings are always replaced: merging them means the same.)

## 7. Testing
- [x] **[M1 onwards]** Unit tests (vitest + jsdom) for generators, the matcher (rule priority, heuristics), selector and XPath helpers, and the undo stack.
- [x] **[M1 onwards]** (strict-CSP page added in M3: `csp.html`) `test-pages/`: static HTML fixtures covering:
  - plain forms and forms without `<form>`
  - inputs linked to a form with `form="id"`
  - React and Vue controlled inputs
  - selects, radios, checkboxes, textarea, contenteditable
  - web components with open shadow roots
  - iframes
  - dynamically added fields
  - inputs with no id or name
  - password + confirm
  - maxlength and pattern
  - a page with a strict CSP (for the custom-code spike)
- [x] **[M1 onwards]** Playwright (WebKit): load each fixture, inject the built engine bundle into the page, run fills, and assert values, fired events (React/Vue state updates), maxlength and undo. Playwright can't load Safari extensions, so this covers the engine, not the extension wiring.
- [x] Manual checklist in Safari for every trigger in section 0, plus the site-access prompt. ([docs/safari-checklist.md](docs/safari-checklist.md))

## 8. Nice to have / later
- [x] Datasets (CSV import) + `getDatasetValue`. (Options → Datasets; one random row per dataset per fill session, so columns of a record stay together. Backed up as their own section.)
- [x] Integrations for custom widgets (React Select, MUI, Vuetify, Angular Material, Google Forms). One generic ARIA handler (`src/engine/widgets.ts`): comboboxes are opened with a pointer click (then ArrowDown), an option is clicked in the listbox they show, and the popup is closed; `role=radio`/`checkbox`/`switch` items are clicked. Tested against real React Select, MUI and Vuetify, and a static Google Forms / Angular Material look-alike (`aria.html`), not real Angular or Google Forms. Undo, multi-selects, option rules, Manage field and ⌘ + double-click on widgets came in 0.8. Limits: undo can't empty a widget without a clear button or an empty option; lists that only load options while typing are treated as text fields; only the options a long virtual list currently shows can be picked.
- [x] "Loaded libraries" for custom code: bundle faker and expose it as `faker` inside custom code. (Done in M3.)
- [x] Polish interface: popup, options, Manage field dialog, context menu, error messages, manifest texts and the app window. Setting "Interface language" (automatic, English, Polish); generator code keeps using the English names, the Polish ones work too.
- [x] Polish numbers: PESEL, NIP, REGON, bank account, ID card (`src/engine/polish.ts`), recognised automatically, also in `tel` and (the digit-only ones) `number` inputs. In the context menu they have their own submenu. Birth-date fields now use the person's birth date, so they match the PESEL.
- [x] Payment cards (`src/engine/card.ts`): a "Card Number" generator with published test numbers, and recognition of expiry, CVC and cardholder fields.
