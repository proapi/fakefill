import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, SCHEMA_VERSION, loadData, matchesModifiers, migrate } from '../../src/shared/storage';

describe('storage', () => {
  it('returns defaults for empty storage', () => {
    const d = migrate(undefined);
    expect(d.version).toBe(SCHEMA_VERSION);
    expect(d.settings).toEqual(DEFAULT_SETTINGS);
  });

  it('fills in missing settings and keeps existing ones', () => {
    const d = migrate({ version: 1, settings: { locale: 'pl', fillFieldModifiers: { alt: true } } });
    expect(d.settings.locale).toBe('pl');
    expect(d.settings.fillFieldModifiers).toEqual({ meta: true, ctrl: false, alt: true, shift: false });
    expect(d.settings.fillFormModifiers).toEqual(DEFAULT_SETTINGS.fillFormModifiers);
    expect(d.fields).toEqual({ named: {}, unnamed: [], option: [] });
  });

  it('migrates v1 data and keeps rules', () => {
    const d = migrate({ version: 1, fields: { named: { a: { name: 'a', action: { kind: 'ignore' } } } }, settings: { locale: 'pl' } });
    expect(d.version).toBe(2);
    expect(d.fields.named.a).toBeDefined();
    expect(d.fields.unnamed).toEqual([]);
    expect(d.settings.shortcuts).toHaveLength(10);
    expect(d.settings.iconAction).toBe('popup');
    expect(d.settings.contextMenu).toBe(true);
  });

  it('writes migrated data back once', async () => {
    const store: Record<string, unknown> = {};
    let writes = 0;
    const area = {
      get: async (k: string) => ({ [k]: store[k] }),
      set: async (items: Record<string, unknown>) => {
        writes++;
        Object.assign(store, JSON.parse(JSON.stringify(items)));
      },
    };
    await loadData(area);
    await loadData(area);
    expect(writes).toBe(1);
  });

  it('matches modifier combinations exactly', () => {
    const e = { metaKey: true, ctrlKey: false, altKey: false, shiftKey: true };
    expect(matchesModifiers(e, DEFAULT_SETTINGS.fillFormModifiers)).toBe(true);
    expect(matchesModifiers(e, DEFAULT_SETTINGS.fillFieldModifiers)).toBe(false);
  });
});
