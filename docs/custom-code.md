# Custom code

A generator's code is the body of a JavaScript function that returns the value:

```js
return 'SAVE-' + faker.string.alphanumeric(6).toUpperCase();
```

Write it in Options → **Generators**: in a generator of your own, as a replacement for a default one, or to run before or after a default one. **Test** runs it without filling anything.

The code gets three variables:

| Variable | What it is |
|---|---|
| `faker` | [Faker](https://fakerjs.dev/api/) in the generator's language |
| `fakeData` | Fakefill's own functions, below |
| `element` | The field being filled, or `null` in Test |

Code that runs **after** a default generator also gets `value`. Return a new value, or nothing to keep it.

The code must return its value at once. `await` and Promises don't work. If it throws an error, a default generator falls back to its built-in value and your own generator gives an empty text. The error is logged in the page's console.

## Examples

A company email address made from the generated person:

```js
const first = fakeData.getGeneratorValue('First Name');
const last = fakeData.getGeneratorValue('Last Name');
return (first + '.' + last).toLowerCase() + '@example.com';
```

A date next week:

```js
return faker.date.soon({ days: 7 }).toISOString().slice(0, 10);
```

A different value depending on the field:

```js
return element?.name === 'sku_old' ? 'OLD-001' : 'NEW-' + faker.string.numeric(3);
```

A row from your own CSV data:

```js
return fakeData.getDatasetValue('Test accounts', 'login');
```

Code after Full Name, to write it in capitals:

```js
return value.toUpperCase();
```

## `fakeData` reference

### Values

| Function | Returns |
|---|---|
| `getGeneratorValue(name)` | A value from another generator. Takes the English name or the one shown in your language. |
| `getLastGeneratedValue(name)` | The last value that generator gave in this fill, or `''`. |
| `getFakeValue(fieldName)` | The value of your named rule for that name, or else of the generator with that name. |
| `getDatasetValue(dataset, column)` | A cell from a dataset. The column is a name or a number, starting at 0. All calls in one fill use the same row. |

Generators for personal data (names, email, password, address and so on) give the same value throughout one fill. Text, dates and numbers are new each time.

### Fields

| Function | What it does |
|---|---|
| `fillElement(el)` | Fills another field by its rules. |
| `getGeneratorMatchForElement(el)` | Returns `{ generator, label, source }`: what the field would get, and why. |
| `getUniqueSelector(el)` | Returns a CSS selector for the element. |
| `triggerInputChangeEvent(el, eventName?)` | Sends `input` and `change`, or just the named event, after you have changed a field yourself. |

In Test there is no page, so `fillElement` does nothing and `getGeneratorMatchForElement` returns `null`.

### The current fill

| Function | Returns |
|---|---|
| `getFillSessionId()` | An id that is the same for all fields of one fill. |
| `getFillSessionType()` | `single`, `form`, `page`, `multiple-fields` or `preview` (Test). |
| `getCurrentGeneratorLabel()` | The name of the running generator. Default generators keep their English names. |

## Where the code runs

On pages, the code runs in the extension's own JavaScript world. It can read and change the page's elements through `element` and `document`, but it can't see variables of the page's scripts. The page's Content Security Policy doesn't block it.

Safari doesn't allow `eval` on extension pages, so the **Test** button runs the code in a JavaScript interpreter, [sval](https://github.com/Siubaak/sval). It is slower, and very new syntax may work on pages but not in Test.
