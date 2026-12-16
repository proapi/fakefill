/**
 * Runs user-written generator code. Content scripts in Safari may use `new Function` (the page's
 * CSP doesn't apply to the extension's isolated world), so that's the fast path. Extension pages
 * (the options page's Test button) forbid it, and a stricter Safari could too, so the code then
 * runs in the sval interpreter instead: slower, but it needs no eval.
 */
import Sval from 'sval';
import { t } from '../shared/i18n';

type Compiled = (...args: unknown[]) => unknown;

const compiled = new Map<string, Compiled>();
let interpreterOnly = false;

/** Force the interpreter (tests, or where eval is known to be blocked). */
export function useInterpreter(on: boolean): void {
  interpreterOnly = on;
}

export const usingInterpreter = (): boolean => interpreterOnly;

const isEvalBlocked = (e: unknown) =>
  e instanceof EvalError || /content security policy|unsafe-eval|evaluate a string/i.test(String((e as Error)?.message ?? e));

/** Runs `code` as a function body with `params` as its arguments; returns what it returns. */
export function runCode(code: string, params: Record<string, unknown>): unknown {
  const names = Object.keys(params);
  if (!interpreterOnly) {
    const key = names.join(',') + '\n' + code;
    let fn = compiled.get(key);
    if (!fn) {
      try {
        fn = new Function(...names, code) as Compiled;
        compiled.set(key, fn);
      } catch (e) {
        if (!isEvalBlocked(e)) throw e;
        interpreterOnly = true;
      }
    }
    if (fn) return fn(...names.map((n) => params[n]));
  }
  const interp = new Sval({ ecmaVer: 'latest', sandBox: false });
  interp.import(params);
  interp.run('exports.__fakefillResult = (function () {\n' + code + '\n})();');
  return interp.exports.__fakefillResult;
}

/** A generator's return value as text: null/undefined -> "". */
export function asText(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object' && typeof (v as Promise<unknown>).then === 'function') {
    throw new Error(t('Generator code must return a value, not a Promise'));
  }
  return String(v);
}
