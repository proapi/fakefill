# Manual Safari checklist

Run after a change that touches the content script, background, popup or options, before committing.
Serve the fixtures with `npm run fixtures` (http://127.0.0.1:5179), build with `npm run build`, and reload the extension in Safari's Developer settings (re-add it from `dist/` when the manifest changed).

## Setup and site access
- [ ] A fresh install with no site access: clicking the toolbar button asks for access to the site; nothing fills before access is given.
- [ ] After "Always Allow on Every Website", double-click triggers work on a page without clicking the toolbar first.

## Triggers (basic.html)
- [ ] ⌘ + double-click a field fills only that field, with no word selection left behind.
- [ ] ⌘ + ⇧ + double-click fills its form; a field outside any form fills alone.
- [ ] Changed double-click modifiers (Settings) take effect without reloading the page.
- [ ] ⌃⇧1 / ⌃⇧2 / ⌃⇧3 fill field / form / page; ⌃⇧4 opens Manage field.
- [ ] A custom shortcut slot (Settings) works, including "fill with a generator".

## Toolbar button
- [ ] Popup: "Fill entire page" always; "Fill input" after focusing a field; "Fill form" when it is in a form.
- [ ] Popup generator picker saves a rule for the focused field.
- [ ] Undo in the popup restores the previous values.
- [ ] Each Toolbar button setting (options, fill field, fill form, fill page) does what it says.

## Context menu
- [ ] Right-click a field → Fakefill → a generator fills it and saves a rule (Options → Fields shows it).
- [ ] Custom generators named `Shop/Coupon` appear under a Shop submenu.
- [ ] "Fill entire form" / "Fill entire page", "Fill selected fields" (select text across inputs first), "Manage field…", "Undo".
- [ ] Turning the context menu off in Settings removes it.

## Polish numbers (polish.html)
- [ ] A form fill gives valid numbers; PESEL matches the birth date; right-click → Fakefill → Polish numbers fills a field.

## Frames (iframe.html)
- [ ] Same-origin and srcdoc frames fill on page fill, double-click and shortcuts.

## Rules and Manage field
- [ ] Manage field: static text, ignore, generator, CSS/XPath selector with Validate, save as unnamed.
- [ ] Ignored fields are skipped by form and page fills but fill on an explicit single fill.

## Generators, datasets, page load, backup (Options)
- [ ] Generators: change an option (e.g. Words → 5), Test, Save; custom code override; before/after code; Reset.
- [ ] Custom generator with `faker` and `fakeData`; it fills on csp.html (strict CSP).
- [ ] Datasets: add a CSV; `fakeData.getDatasetValue` returns a value in Test and on a page.
- [ ] Fill on page load with a whitelist entry `http://127.0.0.1`; dynamic.html also fills fields added later.
- [ ] Backup: Download and Copy; Import merge and overwrite.

## Interface language
- [ ] Settings → Interface language: switching between English and Polski changes the options page, popup, Manage field dialog and context menu.

## Widgets
- [ ] widgets-react.html (React Select, MUI Select, MUI Autocomplete), widgets-vue.html (Vuetify) and aria.html (Google Forms / Angular Material style) fill on form/page fill; every popup closes again.
- [ ] ⌘ + double-click on a React Select, MUI and Vuetify select fills it; a plain click still opens it.
- [ ] Right-click a widget → Manage field… lists its options; "Specific option" is used by the next fill. Undo puts the old choice back.
- [ ] Real Google Forms: a page fill picks radio, checkbox and dropdown answers.
