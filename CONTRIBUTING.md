# Contributing

Bug reports, ideas and pull requests are welcome.

## Reporting a bug

Open an [issue](https://github.com/proapi/fakefill/issues) with:

- what you did, what you expected and what happened
- your Fakefill, Safari and macOS versions
- for a field that is skipped or filled wrongly: its HTML with the label, or a link to a public page

Remove personal data and internal addresses from HTML, screenshots and backups before posting them.

## Pull requests

1. For anything larger than a fix, open an issue first, so we can agree on the approach.
2. [Development](docs/development.md) explains the code and common changes.
3. Add a test for what you change.
4. Make sure these pass:

   ```sh
   npm run typecheck
   npm test
   npm run test:e2e
   ```

5. If you touched the content script, background page, popup or options, also check those parts in Safari with the [checklist](docs/safari-checklist.md).

Fakefill must stay free of network requests and tracking. Generated email addresses must use reserved domains such as `example.com`, and card numbers must be published test numbers.

By contributing you agree that your work is released under the [MIT license](LICENSE).
