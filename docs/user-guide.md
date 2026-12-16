# User guide

- [Filling](#filling)
- [How Fakefill decides what to fill in](#how-fakefill-decides-what-to-fill-in)
- [Rules: telling Fakefill what a field is](#rules-telling-fakefill-what-a-field-is)
- [Generators](#generators)
- [Datasets](#datasets)
- [Settings](#settings)
- [Backup](#backup)
- [Known limits](#known-limits)
- [Troubleshooting](#troubleshooting)

To open the options, click the toolbar button and then **Options**.

## Filling

| What | Mouse | Keyboard | Popup | Right-click menu |
|---|---|---|---|---|
| One field | ⌘ + double-click | ⌃⇧1 | Fill input | a generator |
| Its form | ⌘⇧ + double-click | ⌃⇧2 | Fill form | Fill entire form |
| The page | | ⌃⇧3 | Fill entire page | Fill entire page |
| Selected fields | | | | select text across the fields first, then Fill selected fields |

- A field that isn't inside a form is filled alone when you fill "its form".
- The popup shows **Fill input** and **Fill form** only after you have clicked into a field.
- Form and page fills skip fields that are disabled or read-only, and fields with an "Ignore field" rule. Filling such an ignored field on its own still works.
- Checkboxes are ticked at random, but required ones always. Dropdowns and radio groups get a random option, multi-selects one to three.

**Undo last fill** in the popup puts back the values from before the last fill; use it repeatedly to go further back. Right-click → **Undo fill for this field** restores one field. Undo works until you reload the page.

## How Fakefill decides what to fill in

For each field it uses the first of these that applies:

1. A rule for that field on that page (an *unnamed* or *option* rule), the highest priority first.
2. A rule for fields with that name or id (a *named* rule).
3. A generator with the same name as the field: `name="first_name"` gets First Name, `id="coupon"` gets your own Coupon generator.
4. Automatic recognition, from the field's type, `autocomplete` attribute, label, name, id, placeholder and nearby text.
5. Otherwise, a few words, or a paragraph in a large text box.

Values respect `maxlength`, `minlength`, `min`, `max` and `step`, and `pattern` where possible.

Within one fill all the values describe one person: the email and username are made from the name, and repeated fields such as "confirm password" get the same value.

## Rules: telling Fakefill what a field is

The quickest way is to right-click a field → **Fakefill** → a generator. That fills the field and remembers the choice. The popup's **This field** menu does the same for the focused field.

**Manage field…** gives you all the choices:

<img src="images/manage-field.png" width="560" alt="The Manage field dialog">

- **Value**: automatic, a generator, a static text, or ignore. For dropdowns and radio groups, a specific option; for checkboxes, checked or unchecked. With a custom dropdown, its list opens for a moment while Fakefill reads the options.
- **Every field named "…"** applies to fields with that name or id on every site.
- **This field, on pages matching the URL below** applies to one field. Change the **Page URL** to a regular expression to cover several pages or environments, for example `^https://(staging|test)\.example\.com/checkout`.
- **Selector** is the CSS selector or XPath that finds the field. **Validate** shows how many elements it matches. In CSS, `a >> b` steps into the shadow root of `a`.
- **Priority** decides between several matching rules: the higher number wins.

Options → **Fields** lists all your rules, where you can edit and delete them:

<img src="images/options-fields.png" width="620" alt="The Fields tab with named, unnamed and option rules">

## Generators

| Group | Generators |
|---|---|
| Person | Full Name, First Name, Last Name, Username, Email, Password, Phone, Job Title, Company |
| Address | Address, City, Country, State, Zip |
| Text | Words, Sentence, Paragraph, Text |
| Other | Date & time, Number, Card Number |
| Polish numbers | PESEL, NIP, REGON, Bank Account, ID Card |

In Options → **Generators**, click **Edit** next to a default generator to change its options (password length, phone format, date range and so on) or its language, to replace it with your own code, or to run code before or after it. **Test** shows a sample value.

**Add generator** creates your own:

<img src="images/options-generators.png" width="620" alt="The Generators tab, editing a custom generator">

A `/` in the name makes a submenu in the right-click menu: `Shop/Coupon` appears under Shop. See [Custom code](custom-code.md) for what the code can do.

### Polish numbers

All of them have correct check digits, so forms accept them. They follow the format the field asks for: a NIP comes out as `5138380782` or `513-838-07-82`, depending on the placeholder, length limit and pattern. The PESEL agrees with the birth date in the same form and with the sex of the generated person.

They are random, so a number can happen to belong to a real person or company. Don't use them outside test systems.

### Payment cards

Card Number gives one of the published Visa and Mastercard test numbers, such as `4242 4242 4242 4242`. Payment providers generally accept them in test mode only. Expiry date, CVC and cardholder fields are recognised as well. If the provider puts each card field in its own frame, use **Fill entire page**.

## Datasets

Use your own data when random data won't do, for example test accounts that exist in your system.

1. In Options → **Datasets**, name the dataset and paste a CSV or choose a file. The first row holds the column names. Commas, semicolons and tabs all work as separators.
2. Add a generator that reads it:

   ```js
   return fakeData.getDatasetValue('People', 'email');
   ```

Within one fill every column comes from the same random row, so the email and the password of a test account stay together.

## Settings

**General**

- **Interface language**: English, Polish, or the language Safari uses.
- **Data language**: the language of names, addresses and so on.
- **Toolbar button**: show the popup, or do something at once, such as filling the page.
- **Context menu**: show or hide Fakefill in the right-click menu. **Rebuild** creates it again if it goes missing.
- **autocomplete="off"**: skip fields marked this way in form and page fills.
- **Key events**: also send key presses, for pages that validate only when you type.

**Double-click**: the keys to hold for filling a field and for filling its form.

**Keyboard shortcuts**: ten slots of your own. Besides the fill actions, a shortcut can fill the focused field with a particular generator.

**Fill on page load**: fills pages as soon as they open. By default this works only on the pages you list. An entry matches every URL that starts with it, `*` matches anything, and **RegEx** makes it a regular expression. **Monitor DOM changes** also fills fields that appear later.

## Backup

Options → **Backup** exports generators, rules, datasets and settings as a JSON file. When importing, **Merge** adds to what you have and **Overwrite** replaces it. Settings are always replaced.

Generator code in a backup runs on the pages you fill, so import only files you trust.

The temporary and the installed extension keep separate data. To move from one to the other, export from the first and import into the second.

## Known limits

- **Right-click menu**: Safari can show Fakefill twice when you click a text field. Both entries are the same. Inside `srcdoc` iframes the menu doesn't appear; the mouse and keyboard triggers work there.
- **Custom dropdowns** have to follow the ARIA standard, as React Select, MUI and Vuetify do. Undo can't empty one that has no clear button. One that loads its options only while you type is treated as a text field. In a very long list, only the options currently loaded can be picked.
- **Google Forms and Angular Material** were tested on look-alike pages, not on the real ones.
- **Closed shadow roots** are invisible to extensions.
- **Fields hidden with CSS** aren't filled on page load when the page shows them later.

## Troubleshooting

**Nothing happens on a page.** Check that Fakefill is on in Safari → Settings → Extensions and allowed for the site, then reload the page. Extensions can't run on Safari's own pages.

**It worked and then stopped after an update.** Reload the pages that were open. If Safari still shows the old version, quit and open it again.

**The temporary extension is gone.** Safari removes it when it quits or after 24 hours, and also turns off "Allow unsigned extensions". Turn that on and add the extension again, or install the app.

**`npm run app` finds no signing team.** Add your Apple ID in Xcode → Settings → Accounts. If you have several teams, choose one: `FAKEFILL_TEAM=XXXXXXXXXX npm run app`.

**A field gets the wrong kind of data.** Right-click it and pick the right generator. If it's a common kind of field, please [open an issue](https://github.com/proapi/fakefill/issues) with its HTML, so recognition can improve.

**The page ignores the filled value.** Try Settings → **Key events**.
