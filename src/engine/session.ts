import type { Faker } from '@faker-js/faker';
import {
  DEFAULT_OPTIONS,
  STABLE,
  fakerFor,
  isGeneratorId,
  makeIdentity,
  safeGenerate,
  type GenHints,
  type GenOptions,
  type GeneratorId,
  type Identity,
} from './generators';
import { asText, runCode } from './code';
import { dispatchInputAndChange } from './dom';
import { uniqueSelector } from './selectors';
import {
  customGenerator,
  emptyGenerators,
  generatorLabel,
  generatorTitle,
  isCustomId,
  resolveGenerator,
  type DefaultGeneratorConfig,
  type GeneratorsData,
} from '../shared/generators-list';
import type { UndoEntry } from './undo';
import type { Dataset } from '../shared/csv';
import { t } from '../shared/i18n';

export type SessionType = 'single' | 'form' | 'page' | 'multiple-fields' | 'preview';

/** What custom code can reach outside the session (the engine fills these in; the preview leaves them out). */
export interface SessionHooks {
  fillElement?(el: Element): void;
  matchFor?(el: Element): { generator: string; label: string; source: string } | null;
  fakeValueFor?(fieldName: string): string | null;
  /** CSV tables for getDatasetValue(). */
  datasets?: Dataset[];
}

/** The `fakeData` object generator code receives. */
export interface FakeDataApi {
  getGeneratorValue(name: string): string;
  getLastGeneratedValue(name: string): string;
  getFakeValue(fieldName: string): string;
  fillElement(el: Element): void;
  getGeneratorMatchForElement(el: Element): { generator: string; label: string; source: string } | null;
  getUniqueSelector(el: Element): string;
  triggerInputChangeEvent(el: Element, eventName?: string): void;
  getFillSessionId(): string;
  getFillSessionType(): SessionType;
  getDatasetValue(dataset: string, column: string | number): string;
  getCurrentGeneratorLabel(): string;
}

const MAX_DEPTH = 8;

/**
 * One fill action. Holds one fake identity, so names, email and username agree,
 * and caches "stable" generator values, so password and confirm-password match.
 * Applies the user's generator options, custom code and custom generators.
 */
export class FillSession {
  readonly id = Math.random().toString(36).slice(2, 10);
  readonly identity: Identity;
  readonly entries: UndoEntry[] = [];
  readonly lastValues = new Map<string, string>();
  /** Errors thrown by generator code in this session (also logged). */
  readonly errors: string[] = [];
  private readonly stable = new Map<string, string>();
  /** One row per dataset per session, so columns of the same record go together. */
  private readonly datasetRows = new Map<string, number>();
  private depth = 0;

  constructor(
    readonly type: SessionType,
    readonly f: Faker,
    readonly opts: GenOptions = DEFAULT_OPTIONS,
    readonly gens: GeneratorsData = emptyGenerators(),
    readonly hooks: SessionHooks = {},
  ) {
    this.identity = makeIdentity(f);
  }

  private config(id: string): DefaultGeneratorConfig | undefined {
    return isGeneratorId(id) ? this.gens.defaults[id as keyof GeneratorsData['defaults']] : undefined;
  }

  /** True when the generator's value comes from user code (custom generator or code override). */
  hasCode(id: string): boolean {
    if (isCustomId(id)) return true;
    const c = this.config(id);
    return !!(c?.useCode && c.code.trim());
  }

  /** The options a default generator uses: built-in defaults < user's options < per-field hints. */
  optionsFor(id: string, hints?: GenHints): GenOptions & GenHints {
    return { ...this.opts, ...this.config(id)?.options, ...hints };
  }

  value(id: string, hints?: GenHints, el: Element | null = null): string {
    if (isCustomId(id)) return this.customValue(id, el);
    const gid: GeneratorId = isGeneratorId(id) ? id : 'words';
    const cacheable = STABLE.has(gid) && !hints;
    if (cacheable) {
      const cached = this.stable.get(gid);
      if (cached !== undefined) return cached;
    }
    const cfg = this.config(gid);
    const f = cfg?.locale ? fakerFor(cfg.locale) : this.f;
    const builtIn = () => safeGenerate(gid, { f, identity: this.identity, opts: this.optionsFor(gid, hints) });
    let v: string;
    if (cfg && (cfg.before.trim() || cfg.after.trim() || (cfg.useCode && cfg.code.trim()))) {
      if (cfg.before.trim()) this.run(cfg.before, gid, el, f);
      v = cfg.useCode && cfg.code.trim() ? this.run(cfg.code, gid, el, f, undefined, builtIn) : builtIn();
      if (cfg.after.trim()) v = this.runAfter(cfg.after, gid, el, f, v) ?? v;
    } else {
      v = builtIn();
    }
    if (cacheable) this.stable.set(gid, v);
    this.lastValues.set(gid, v);
    return v;
  }

  private customValue(id: string, el: Element | null): string {
    const g = customGenerator(id);
    if (!g) return '';
    const f = g.locale ? fakerFor(g.locale) : this.f;
    const v = this.run(g.code, id, el, f, undefined, () => '');
    this.lastValues.set(id, v);
    return v;
  }

  /** Runs generator code; on an error logs it and returns fallback() (the built-in value or ""). */
  private run(code: string, id: string, el: Element | null, f: Faker, value?: string, fallback: () => string = () => ''): string {
    const out = this.exec(code, id, el, f, value);
    return out.ok ? asText(out.value) : fallback();
  }

  /** `after` code: null when it returns nothing or fails (keep the value). */
  private runAfter(code: string, id: string, el: Element | null, f: Faker, value: string): string | null {
    const out = this.exec(code, id, el, f, value);
    return out.ok && out.value !== undefined && out.value !== null ? asText(out.value) : null;
  }

  private exec(code: string, id: string, el: Element | null, f: Faker, value?: string): { ok: boolean; value?: unknown } {
    if (this.depth >= MAX_DEPTH) {
      this.fail(id, new Error(t('generators call each other too deeply')));
      return { ok: false };
    }
    this.depth++;
    try {
      const params: Record<string, unknown> = { fakeData: this.api(id, el), faker: f, element: el };
      if (value !== undefined) params.value = value;
      const v = runCode(code, params);
      asText(v); // rejects Promises
      return { ok: true, value: v };
    } catch (e) {
      this.fail(id, e);
      return { ok: false };
    } finally {
      this.depth--;
    }
  }

  /** A cell of a random row (the same row for the whole session); column by name or 0-based index. */
  datasetValue(name: string, column: string | number): string {
    const list = this.hooks.datasets ?? [];
    const key = name.trim().toLowerCase();
    const ds = list.find((d) => d.id === name) ?? list.find((d) => d.name.trim().toLowerCase() === key);
    if (!ds) throw new Error(t('No dataset called "{name}"', { name }));
    if (!ds.rows.length) return '';
    let row = this.datasetRows.get(ds.id);
    if (row === undefined) {
      row = this.f.number.int({ min: 0, max: ds.rows.length - 1 });
      this.datasetRows.set(ds.id, row);
    }
    const col = typeof column === 'number' ? column : ds.columns.findIndex((c) => c.trim().toLowerCase() === String(column).trim().toLowerCase());
    if (col < 0 || col >= ds.columns.length) throw new Error(t('Dataset "{name}" has no column "{column}"', { name: ds.name, column }));
    return ds.rows[row][col] ?? '';
  }

  private fail(id: string, e: unknown): void {
    const msg = generatorTitle(id) + ': ' + (e instanceof Error ? e.message : String(e));
    this.errors.push(msg);
    console.warn('[Fakefill] generator code failed:', msg);
  }

  /** The `fakeData` API for code running for generator `id` (on field `el`, if any). */
  api(id: string, el: Element | null): FakeDataApi {
    const resolve = (name: string) => resolveGenerator(String(name));
    return {
      getGeneratorValue: (name) => {
        const g = resolve(name);
        if (!g) throw new Error(t('No generator called "{name}"', { name }));
        return this.value(g, undefined, el);
      },
      getLastGeneratedValue: (name) => {
        const g = resolve(name);
        return (g && this.lastValues.get(g)) ?? '';
      },
      getFakeValue: (fieldName) => {
        const fromRule = this.hooks.fakeValueFor?.(String(fieldName));
        if (fromRule !== null && fromRule !== undefined) return fromRule;
        const g = resolve(fieldName);
        return g ? this.value(g, undefined, el) : '';
      },
      fillElement: (target) => this.hooks.fillElement?.(target),
      getGeneratorMatchForElement: (target) => this.hooks.matchFor?.(target) ?? null,
      getUniqueSelector: (target) => uniqueSelector(target),
      triggerInputChangeEvent: (target, eventName) => {
        if (eventName) target.dispatchEvent(new Event(eventName, { bubbles: true, composed: true }));
        else dispatchInputAndChange(target);
      },
      getFillSessionId: () => this.id,
      getFillSessionType: () => this.type,
      getDatasetValue: (dataset, column) => this.datasetValue(String(dataset), column),
      getCurrentGeneratorLabel: () => generatorLabel(id),
    };
  }
}
