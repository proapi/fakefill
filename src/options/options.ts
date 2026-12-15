import { loadData, saveData, type Locale } from '../shared/storage';

const locale = document.getElementById('locale') as HTMLSelectElement;
const ignoreOff = document.getElementById('ignoreAutocompleteOff') as HTMLInputElement;
const saved = document.getElementById('saved') as HTMLElement;

async function main(): Promise<void> {
  const data = await loadData();
  locale.value = data.settings.locale;
  ignoreOff.checked = data.settings.ignoreAutocompleteOff;

  const save = async () => {
    const d = await loadData();
    d.settings.locale = locale.value as Locale;
    d.settings.ignoreAutocompleteOff = ignoreOff.checked;
    await saveData(d);
    saved.hidden = false;
    setTimeout(() => (saved.hidden = true), 1200);
  };
  locale.addEventListener('change', save);
  ignoreOff.addEventListener('change', save);
}

void main();
