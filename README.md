# Fakefill

Fakefill is a Safari extension for macOS that fills forms with realistic fake data. Hold ⌘ and double-click a field to fill it, or ⌘⇧ and double-click to fill its whole form. It is made for developers and testers who are tired of typing "asdf" into the same sign-up form.

<img src="docs/images/filled-form.png" width="620" alt="A sign-up form filled by Fakefill: name, matching email address, phone, company, address, birth date and message">

Everything runs on your Mac. Fakefill makes no network requests and collects nothing.

## Features

- **Recognises fields by itself**, from their type, label, name, placeholder and `autocomplete` attribute, in English and Polish.
- **One person per fill.** Name, email and username belong together, password and "confirm password" match, and email addresses use `example.com`-style domains that reach nobody.
- **Works with modern pages**: React, Vue, shadow DOM, iframes, fields added later, and custom dropdowns such as React Select, MUI and Vuetify.
- **Rules for the fields it guesses wrong**: pick a generator, a fixed text or "ignore" for a field, by name on every site or by URL and selector.
- **Your own generators** in JavaScript, with [Faker](https://fakerjs.dev) built in, and your own CSV data.
- **Polish numbers** (PESEL, NIP, REGON, bank account, ID card) with correct check digits, and **test payment cards**.
- **Undo**, a right-click menu, configurable keyboard shortcuts, and filling on page load for the sites you choose.
- Generated data and the interface are available in English and Polish.

<p>
<img src="docs/images/popup.png" width="200" alt="The toolbar popup with Fill input, Fill form, Fill entire page and Undo buttons">
<img src="docs/images/manage-field.png" width="480" alt="The Manage field dialog, setting a fixed text for one field">
</p>

## Install

Fakefill isn't in the App Store, so you build it yourself. You need a Mac with Safari and [Node.js](https://nodejs.org) 22.12 or later. Download or clone this repository, open a terminal in its folder and choose one of the two ways.

### Permanently, as an app

This also needs Xcode and an Apple ID. A free Apple ID is enough.

1. In Xcode → Settings → Accounts, add your Apple ID.
2. Build and install:

   ```sh
   npm install
   npm run app
   ```

   This builds the extension, signs it with your Apple ID's team, puts `Fakefill.app` in `/Applications` and opens it.
3. In Safari → Settings → Extensions, turn on Fakefill.
4. Choose **Always Allow on Every Website**, or allow only the sites you want. Fakefill does nothing on a page until it is allowed there.

To update, get the new version of the code and run `npm install` and `npm run app` again. Your settings stay.

### Temporarily, without Xcode

Safari removes a temporary extension when it quits, or after 24 hours.

1. Build the extension into `dist/`:

   ```sh
   npm install
   npm run build
   ```

2. In Safari → Settings → Advanced, turn on **Show features for web developers**.
3. In the Developer tab that appears, turn on **Allow unsigned extensions**.
4. In the same tab, click **Add Temporary Extension…** and choose the `dist` folder.
5. Allow Fakefill on websites, as in step 4 above.

Something not working? See [Troubleshooting](docs/user-guide.md#troubleshooting).

## Use

| To do this | Do this |
|---|---|
| Fill one field | ⌘ + double-click it, or ⌃⇧1 when it is focused |
| Fill its form | ⌘⇧ + double-click any of its fields, or ⌃⇧2 |
| Fill the whole page | Toolbar button → **Fill entire page**, or ⌃⇧3 |
| Choose what a field gets | Right-click it → **Fakefill** → a generator. Fakefill remembers it for that field. |
| Set a fixed text, or skip a field | Right-click it → **Fakefill** → **Manage field…**, or ⌃⇧4 |
| Undo | Toolbar button → **Undo last fill** |

The [user guide](docs/user-guide.md) covers rules, generators, datasets, settings and backups. [Custom code](docs/custom-code.md) shows how to write generators.

## Privacy and security

- Fakefill makes no network requests. Settings, rules and datasets are kept in Safari's storage for the extension, on your Mac.
- It asks for access to websites because it has to read a form to recognise its fields, and write to fill them. A small script runs on the pages you allow, and the fill engine loads when you first use it there.
- Generator code that you write, or import in a backup, runs with access to the page being filled. Import only backups you trust.
- Generated Polish numbers are random but valid, so one can belong to a real person or company. Use them in test systems only.

## Limits

- It is tested on Safari 27 and macOS 27. It is compiled for Safari 16 and later, but nobody has checked older versions.
- Safari on iPhone and iPad isn't supported.
- A page fill can't see into closed shadow roots.
- Undo can't empty a custom dropdown that has no clear button.

More in [Known limits](docs/user-guide.md#known-limits).

## Develop

```sh
npm install
npm test                          # unit tests
npx playwright install webkit     # once
npm run test:e2e                  # browser tests
npm run fixtures                  # practice pages on http://127.0.0.1:5179
```

[Development](docs/development.md) explains the architecture, the Safari quirks behind it, and how to add generators or a language. Bug reports and pull requests are welcome: see [Contributing](CONTRIBUTING.md).

## Credits

Fakefill is inspired by [Fake Data](https://fakedata.pro), an extension for Chrome. It is an independent project with its own code, not affiliated with or endorsed by the makers of Fake Data.

It bundles [Faker](https://github.com/faker-js/faker) and [sval](https://github.com/Siubaak/sval); see [third-party notices](THIRD-PARTY-NOTICES.md).

## License

[MIT](LICENSE)
