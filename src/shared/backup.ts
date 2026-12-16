/** Backup & Restore: export chosen sections as JSON; import them by overwriting or merging. Pure, no DOM. */
import { t } from './i18n';
import { applyUpdate } from './rules';
import { migrate, SCHEMA_VERSION, type StoredData } from './storage';

export type Section = 'generators' | 'fields' | 'datasets' | 'settings';
export const SECTIONS: Section[] = ['generators', 'fields', 'datasets', 'settings'];

export interface BackupFile {
  app: 'fakefill';
  version: number;
  exportedAt: string;
  generators?: StoredData['generators'];
  fields?: StoredData['fields'];
  settings?: StoredData['settings'];
  datasets?: StoredData['datasets'];
}

export function exportBackup(data: StoredData, sections: Section[]): BackupFile {
  const out: BackupFile = { app: 'fakefill', version: SCHEMA_VERSION, exportedAt: new Date().toISOString() };
  for (const s of sections) (out as unknown as Record<string, unknown>)[s] = structuredCloneish(data[s]);
  return out;
}

const structuredCloneish = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export interface ImportResult {
  data: StoredData;
  /** Sections found in the file and imported. */
  imported: Section[];
  /** Sections asked for but not in the file. */
  missing: Section[];
}

/** Parses a backup and applies the chosen sections to `current`. Throws on a file that isn't a Fakefill backup. */
export function importBackup(current: StoredData, text: string, sections: Section[], mode: 'overwrite' | 'merge'): ImportResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error(t('This is not valid JSON.'));
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(t('This is not a Fakefill backup.'));
  const file = raw as Partial<BackupFile> & Record<string, unknown>;
  if (file.app !== 'fakefill' && !SECTIONS.some((s) => s in file)) throw new Error(t('This is not a Fakefill backup.'));
  // Normalise through the storage migration, so older backups and missing keys are handled.
  const incoming = migrate({ version: typeof file.version === 'number' ? file.version : 1, ...pick(file) });
  const next = structuredCloneish(current);
  const imported: Section[] = [];
  const missing: Section[] = [];
  for (const s of sections) {
    if (!(s in file)) {
      missing.push(s);
      continue;
    }
    imported.push(s);
    if (s === 'settings') {
      next.settings = incoming.settings; // settings have no meaningful merge: the file's values win
    } else if (s === 'generators') {
      if (mode === 'overwrite') next.generators = incoming.generators;
      else {
        next.generators.defaults = { ...next.generators.defaults, ...incoming.generators.defaults };
        for (const g of incoming.generators.custom) {
          const i = next.generators.custom.findIndex((x) => x.id === g.id || x.name.toLowerCase() === g.name.toLowerCase());
          if (i >= 0) next.generators.custom[i] = g;
          else next.generators.custom.push(g);
        }
      }
    } else if (s === 'datasets') {
      if (mode === 'overwrite') next.datasets = incoming.datasets;
      else {
        for (const ds of incoming.datasets) {
          const i = next.datasets.findIndex((x) => x.id === ds.id || x.name.toLowerCase() === ds.name.toLowerCase());
          if (i >= 0) next.datasets[i] = ds;
          else next.datasets.push(ds);
        }
      }
    } else {
      if (mode === 'overwrite') next.fields = incoming.fields;
      else {
        let f = next.fields;
        for (const r of Object.values(incoming.fields.named)) f = applyUpdate(f, { add: { type: 'named', rule: r } });
        for (const r of incoming.fields.unnamed) f = applyUpdate(f, { add: { type: 'unnamed', rule: r } });
        for (const r of incoming.fields.option) f = applyUpdate(f, { add: { type: 'option', rule: r } });
        next.fields = f;
      }
    }
  }
  return { data: next, imported, missing };
}

function pick(file: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const s of SECTIONS) if (s in file) out[s] = file[s];
  return out;
}
