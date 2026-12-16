/**
 * The fill engine. Injected on demand into a frame (scripting.executeScript, isolated world),
 * where it registers globalThis.__fakefill for the content script and the popup.
 */
import { fakerFor } from './generators';
import { fieldsForScope, isUsable, isVisible } from './collect';
import { fillElements, type FillCtx } from './filler';
import { classify, fallback } from './heuristics';
import { openManageDialog } from './manage';
import { fieldInfo, findRule, ruleUpdateFor } from './rules';
import { countMatches, uniqueSelector } from './selectors';
import { FillSession, type SessionType } from './session';
import { UndoStack } from './undo';
import { widgetsIdle } from './widgets';
import { DEFAULT_SETTINGS } from '../shared/storage';
import { emptyRules, namedKey, type Action } from '../shared/rules';
import { emptyGenerators, generatorLabel, resolveGenerator, setCustomGenerators } from '../shared/generators-list';
import { setUiLanguage } from '../shared/i18n';
import type { FakefillEngine, FillContext, FillScope } from '../shared/types';

function createEngine(): FakefillEngine {
  const undo = new UndoStack();
  const settingsOf = (ctx: FillContext) => ({ ...DEFAULT_SETTINGS, ...ctx.settings });
  const hrefOf = (ctx: FillContext) => ctx.href ?? location.href;

  function newSession(type: SessionType, ctx: FillContext, fctx: FillCtx): FillSession {
    const s = settingsOf(ctx);
    setUiLanguage(s.uiLanguage);
    const gens = ctx.generators ?? emptyGenerators();
    setCustomGenerators(gens.custom);
    const session: FillSession = new FillSession(type, fakerFor(s.locale), undefined, gens, {
      datasets: ctx.datasets,
      fillElement: (el) => void fillElements([el], session, { ...fctx, scope: 'single', forced: undefined }),
      matchFor: (el) => {
        const rule = findRule(el, fctx.rules, fctx.href);
        if (rule && rule.action.kind === 'generator') {
          return { generator: rule.action.generator, label: generatorLabel(rule.action.generator), source: rule.type };
        }
        if (rule) return { generator: '', label: rule.action.kind, source: rule.type };
        const m = classify(el) ?? fallback(el);
        return { generator: m.generator, label: generatorLabel(m.generator), source: m.reason };
      },
      fakeValueFor: (name) => {
        const r = fctx.rules?.named[namedKey(name)];
        if (!r) return null;
        if (r.action.kind === 'static') return r.action.text;
        if (r.action.kind === 'generator') {
          const g = resolveGenerator(r.action.generator);
          return g ? session.value(g) : null;
        }
        return '';
      },
    });
    return session;
  }

  const run = (scope: FillScope, fields: Element[], ctx: FillContext, forced?: Action) => {
    const fctx: FillCtx = { scope, rules: ctx.rules, href: hrefOf(ctx), forced, keyEvents: settingsOf(ctx).keyEvents };
    const session = newSession(scope === 'selection' ? 'multiple-fields' : scope, ctx, fctx);
    const filled = fillElements(fields, session, fctx);
    undo.push(session.entries);
    return { filled, sessionId: session.id };
  };

  const scoped = (scope: FillScope, target: Element | null, ctx: FillContext) => fieldsForScope(scope, target, settingsOf(ctx));

  return {
    version: 5,
    idle: () => widgetsIdle().then(() => undefined),
    fill: (scope, target, ctx = {}) => run(scope, scoped(scope, target, ctx), ctx),
    fillFields: (fields, ctx = {}) => {
      const s = settingsOf(ctx);
      const usable = fields.filter(
        (el) => el.isConnected && isUsable(el) && isVisible(el) &&
          !(s.ignoreAutocompleteOff && el.getAttribute('autocomplete')?.trim().toLowerCase() === 'off'),
      );
      return run('page', usable, ctx);
    },
    fillWith: (target, action, ctx = {}) => run('single', scoped('single', target, ctx), ctx, action),
    fieldInfo: (target, ctx = {}) => {
      setUiLanguage(ctx.settings?.uiLanguage);
      setCustomGenerators(ctx.generators?.custom);
      return fieldInfo(target, ctx.rules ?? emptyRules(), hrefOf(ctx));
    },
    ruleUpdateFor: (target, action, ctx = {}) => ruleUpdateFor(target, action, ctx.rules ?? emptyRules(), hrefOf(ctx)),
    manage: (target, opts) => {
      setCustomGenerators(opts.generators?.custom);
      void openManageDialog(target, opts);
    },
    uniqueSelector,
    countMatches: (selector, type) => countMatches(selector, type),
    undo: (el) => undo.undo(el ?? undefined),
    canUndo: () => undo.canUndo,
    lastFillAt: () => undo.lastAt,
  };
}

// A newer engine replaces an older one left in the frame by a previous version of the extension.
if (!globalThis.__fakefill || globalThis.__fakefill.version < 5) globalThis.__fakefill = createEngine();
