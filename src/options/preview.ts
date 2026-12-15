/** Runs a generator on the options page (the Test buttons). */
import { useInterpreter } from '../engine/code';
import { fakerFor } from '../engine/generators';
import { FillSession } from '../engine/session';
import { setCustomGenerators, type GeneratorsData } from '../shared/generators-list';
import type { Locale } from '../shared/storage';
import type { Dataset } from '../shared/csv';

// Extension pages forbid eval, so generator code runs in the interpreter here.
useInterpreter(true);

export function preview(id: string, gens: GeneratorsData, locale: Locale, datasets: Dataset[] = []): { value: string; errors: string[] } {
  setCustomGenerators(gens.custom);
  const session = new FillSession('preview', fakerFor(locale), undefined, gens, { datasets });
  try {
    const value = session.value(id, undefined, null);
    return { value, errors: session.errors };
  } catch (e) {
    return { value: '', errors: [...session.errors, e instanceof Error ? e.message : String(e)] };
  }
}
