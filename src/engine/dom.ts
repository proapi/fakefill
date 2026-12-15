/** Setting values the way a user would, so React, Vue and Angular notice. */

function protoSetter(el: Element, prop: string): ((this: Element, v: unknown) => void) | undefined {
  // Start at the prototype: React installs its own value tracker on the instance.
  for (let proto = Object.getPrototypeOf(el); proto; proto = Object.getPrototypeOf(proto)) {
    const desc = Object.getOwnPropertyDescriptor(proto, prop);
    if (desc?.set) return desc.set;
  }
  return undefined;
}

export function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string): void {
  const set = protoSetter(el, 'value');
  if (set) set.call(el, value);
  else el.value = value;
}

export function setNativeChecked(el: HTMLInputElement, checked: boolean): void {
  const set = protoSetter(el, 'checked');
  if (set) set.call(el, checked);
  else el.checked = checked;
}

/** A synthetic key event for pages that validate on keydown/keyup (key: the value's last character). */
export function dispatchKey(el: Element, type: string, key: string): void {
  el.dispatchEvent(new KeyboardEvent(type, { bubbles: true, composed: true, cancelable: true, key: key || 'Unidentified' }));
}

export function dispatchInputAndChange(el: Element, data: string | null = null): void {
  el.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertReplacementText', data }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

export function dispatchFocus(el: Element): void {
  el.dispatchEvent(new FocusEvent('focus'));
  el.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));
}

export function dispatchBlur(el: Element): void {
  el.dispatchEvent(new FocusEvent('blur'));
  el.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }));
}

/** Replaces a contenteditable's content with plain text, one line per paragraph. */
export function setEditableText(el: HTMLElement, text: string): void {
  el.replaceChildren();
  text.split('\n').forEach((line, i) => {
    if (i > 0) el.appendChild(el.ownerDocument.createElement('br'));
    if (line) el.appendChild(el.ownerDocument.createTextNode(line));
  });
  el.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertReplacementText', data: text }));
}
