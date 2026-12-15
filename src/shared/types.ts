import type { Settings } from './storage';

export type FillScope = 'single' | 'form' | 'page';

export interface FillOutcome {
  filled: number;
  sessionId: string;
}

/** Exposed by engine.js (injected on demand) as globalThis.__fakefill. */
export interface FakefillEngine {
  version: number;
  fill(scope: FillScope, target: Element | null, settings?: Partial<Settings>): FillOutcome;
  undo(): number;
  canUndo(): boolean;
  lastFillAt(): number;
}

export interface ContentState {
  /** A fillable field is focused in this frame. */
  hasFocus: boolean;
  /** The focused field belongs to a form. */
  inForm: boolean;
  /** When a fillable field in this frame last got focus (ms since epoch). */
  focusAt: number;
  /** The frame has at least one form control. */
  hasFields: boolean;
  canUndo: boolean;
  lastFillAt: number;
}

/** Exposed by content.js (always loaded) as globalThis.__fakefillContent. */
export interface FakefillContent {
  state(): ContentState;
  fill(scope: FillScope): Promise<number>;
  undo(): number;
}

declare global {
  // eslint-disable-next-line no-var
  var __fakefill: FakefillEngine | undefined;
  // eslint-disable-next-line no-var
  var __fakefillContent: FakefillContent | undefined;
}
