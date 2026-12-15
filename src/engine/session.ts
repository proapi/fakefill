import type { Faker } from '@faker-js/faker';
import { DEFAULT_OPTIONS, STABLE, makeIdentity, safeGenerate, type GenOptions, type GeneratorId, type Identity } from './generators';
import type { UndoEntry } from './undo';

export type SessionType = 'single' | 'form' | 'page' | 'multiple-fields' | 'preview';

/**
 * One fill action. Holds one fake identity, so names, email and username agree,
 * and caches "stable" generator values, so password and confirm-password match.
 */
export class FillSession {
  readonly id = Math.random().toString(36).slice(2, 10);
  readonly identity: Identity;
  readonly entries: UndoEntry[] = [];
  readonly lastValues = new Map<GeneratorId, string>();
  private readonly stable = new Map<GeneratorId, string>();

  constructor(
    readonly type: SessionType,
    readonly f: Faker,
    readonly opts: GenOptions = DEFAULT_OPTIONS,
  ) {
    this.identity = makeIdentity(f);
  }

  value(id: GeneratorId, options?: Partial<GenOptions>): string {
    const cacheable = STABLE.has(id) && !options;
    if (cacheable) {
      const cached = this.stable.get(id);
      if (cached !== undefined) return cached;
    }
    const v = safeGenerate(id, { f: this.f, identity: this.identity, opts: { ...this.opts, ...options } });
    if (cacheable) this.stable.set(id, v);
    this.lastValues.set(id, v);
    return v;
  }
}
