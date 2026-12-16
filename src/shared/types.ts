import type { Settings } from './storage';
import type { Action, FieldRules, OptionAction, RulesUpdate, SelectorType, TextAction } from './rules';
import type { GeneratorsData } from './generators-list';
import type { Dataset } from './csv';
import type { UiLanguage } from './i18n';

export type FillScope = 'single' | 'form' | 'page' | 'selection';

export interface FillOutcome {
  filled: number;
  sessionId: string;
}

export interface FillContext {
  settings?: Partial<Settings>;
  rules?: FieldRules;
  /** The page URL rules are matched against; defaults to location.href. */
  href?: string;
  generators?: GeneratorsData;
  datasets?: Dataset[];
}

/** What the popup and the Manage Field dialog show about a field. */
export interface FieldInfo {
  kind: 'text' | 'option';
  /** e.g. <input type="email" name="email"> */
  description: string;
  action: TextAction | OptionAction | null;
  ruleType: 'named' | 'unnamed' | 'option' | 'generator-name' | null;
  /** The name of the matching named rule. */
  ruleName: string;
  /** Label of the generator automatic recognition would use. */
  auto: string;
  /** The name a new named rule would get (name, or a non-generated id); null when the field has neither. */
  name: string | null;
  /** Choices for selects and radio groups. */
  options: { value: string; label: string }[];
  checkbox: boolean;
}

export interface ManageOptions {
  rules: FieldRules;
  href: string;
  generators?: GeneratorsData;
  uiLanguage?: UiLanguage;
  onSave(update: RulesUpdate): Promise<void> | void;
}

/** Exposed by engine.js (injected on demand) as globalThis.__fakefill. */
export interface FakefillEngine {
  version: number;
  /** Resolves when queued widget fills (custom selects) are done. */
  idle(): Promise<void>;
  fill(scope: FillScope, target: Element | null, ctx?: FillContext): FillOutcome;
  /** Fills exactly these fields (page-load monitoring), as a page fill would. */
  fillFields(fields: Element[], ctx?: FillContext): FillOutcome;
  /** Fills one field with the given action, ignoring rules. */
  fillWith(target: Element, action: Action, ctx?: FillContext): FillOutcome;
  fieldInfo(target: Element, ctx?: FillContext): FieldInfo;
  /** The storage change that makes `action` the field's rule (null: back to automatic). */
  ruleUpdateFor(target: Element, action: Action | null, ctx?: FillContext): RulesUpdate;
  manage(target: Element, opts: ManageOptions): void;
  uniqueSelector(el: Element): string;
  /** -1 for an invalid selector. */
  countMatches(selector: string, type: SelectorType): number;
  /** Undo the last fill, or with `el` only that field. */
  undo(el?: Element | null): number;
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

export type MenuMessage =
  | { action: 'generator'; generator: string }
  | { action: 'fill-form' | 'fill-page' | 'fill-selection' | 'manage' | 'undo-field' | 'undo-last' };

export type CommandName = 'fill-field' | 'fill-form' | 'fill-page' | 'manage-field';

/** Exposed by content.js (always loaded) as globalThis.__fakefillContent. Called via scripting.executeScript. */
export interface FakefillContent {
  state(): ContentState;
  fill(scope: FillScope): Promise<number>;
  undo(): number;
  /** About the focused field. */
  fieldInfo(): Promise<FieldInfo | null>;
  /** Saves a rule for the focused field and fills it. */
  applyAction(action: Action | null): Promise<void>;
  manageFocused(): Promise<void>;
  /** A context-menu click. `targeted`: sent to this frame only (frameId known). */
  onMenu(msg: MenuMessage, targeted: boolean): Promise<void>;
  command(name: CommandName): Promise<void>;
}

declare global {
  // eslint-disable-next-line no-var
  var __fakefill: FakefillEngine | undefined;
  // eslint-disable-next-line no-var
  var __fakefillContent: FakefillContent | undefined;
}
