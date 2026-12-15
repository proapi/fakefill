/**
 * The fill engine. Injected on demand into a frame (scripting.executeScript, isolated world),
 * where it registers globalThis.__fakefill for the content script and the popup.
 */
import { fakerFor } from './generators';
import { fieldsForScope } from './collect';
import { fillElements } from './filler';
import { FillSession } from './session';
import { UndoStack } from './undo';
import { DEFAULT_SETTINGS, type Settings } from '../shared/storage';
import type { FakefillEngine, FillScope } from '../shared/types';

function createEngine(): FakefillEngine {
  const undo = new UndoStack();
  return {
    version: 1,
    fill(scope: FillScope, target: Element | null, settings: Partial<Settings> = {}) {
      const s = { ...DEFAULT_SETTINGS, ...settings };
      const session = new FillSession(scope, fakerFor(s.locale));
      const filled = fillElements(fieldsForScope(scope, target, s), session);
      undo.push(session.entries);
      return { filled, sessionId: session.id };
    },
    undo: () => undo.undo(),
    canUndo: () => undo.canUndo,
    lastFillAt: () => undo.lastAt,
  };
}

if (!globalThis.__fakefill) globalThis.__fakefill = createEngine();
