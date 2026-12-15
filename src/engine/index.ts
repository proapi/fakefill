/**
 * The fill engine. Injected on demand into a frame (scripting.executeScript, isolated world),
 * where it registers globalThis.__fakefill for the content script and the popup.
 */
import { fakerFor } from './generators';
import { fieldsForScope } from './collect';
import { fillElements } from './filler';
import { openManageDialog } from './manage';
import { fieldInfo, ruleUpdateFor } from './rules';
import { countMatches, uniqueSelector } from './selectors';
import { FillSession } from './session';
import { UndoStack } from './undo';
import { DEFAULT_SETTINGS } from '../shared/storage';
import { emptyRules, type Action } from '../shared/rules';
import type { FakefillEngine, FillContext, FillScope } from '../shared/types';

function createEngine(): FakefillEngine {
  const undo = new UndoStack();
  const settingsOf = (ctx: FillContext) => ({ ...DEFAULT_SETTINGS, ...ctx.settings });
  const hrefOf = (ctx: FillContext) => ctx.href ?? location.href;

  const run = (scope: FillScope, target: Element | null, ctx: FillContext, forced?: Action) => {
    const s = settingsOf(ctx);
    const session = new FillSession(scope === 'selection' ? 'multiple-fields' : scope, fakerFor(s.locale));
    const fields = fieldsForScope(scope, target, s);
    const filled = fillElements(fields, session, { scope, rules: ctx.rules, href: hrefOf(ctx), forced });
    undo.push(session.entries);
    return { filled, sessionId: session.id };
  };

  return {
    version: 2,
    fill: (scope, target, ctx = {}) => run(scope, target, ctx),
    fillWith: (target, action, ctx = {}) => run('single', target, ctx, action),
    fieldInfo: (target, ctx = {}) => fieldInfo(target, ctx.rules ?? emptyRules(), hrefOf(ctx)),
    ruleUpdateFor: (target, action, ctx = {}) => ruleUpdateFor(target, action, ctx.rules ?? emptyRules(), hrefOf(ctx)),
    manage: (target, opts) => void openManageDialog(target, opts),
    uniqueSelector,
    countMatches: (selector, type) => countMatches(selector, type),
    undo: (el) => undo.undo(el ?? undefined),
    canUndo: () => undo.canUndo,
    lastFillAt: () => undo.lastAt,
  };
}

if (!globalThis.__fakefill) globalThis.__fakefill = createEngine();
