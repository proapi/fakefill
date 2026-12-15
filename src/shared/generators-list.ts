/** The 20 default generators, in UI order. Faker-free, so the popup, options page and background can use it. */
export const DEFAULT_GENERATORS = [
  { id: 'fullName', label: 'Full Name' },
  { id: 'firstName', label: 'First Name' },
  { id: 'lastName', label: 'Last Name' },
  { id: 'username', label: 'Username' },
  { id: 'email', label: 'Email' },
  { id: 'password', label: 'Password' },
  { id: 'phone', label: 'Phone' },
  { id: 'jobTitle', label: 'Job Title' },
  { id: 'company', label: 'Company' },
  { id: 'address', label: 'Address' },
  { id: 'city', label: 'City' },
  { id: 'country', label: 'Country' },
  { id: 'state', label: 'State' },
  { id: 'zip', label: 'Zip' },
  { id: 'words', label: 'Words' },
  { id: 'sentence', label: 'Sentence' },
  { id: 'paragraph', label: 'Paragraph' },
  { id: 'text', label: 'Text' },
  { id: 'dateTime', label: 'Date & time' },
  { id: 'number', label: 'Number' },
] as const;

export type DefaultGeneratorId = (typeof DEFAULT_GENERATORS)[number]['id'];

const INTERNAL_LABELS: Record<string, string> = { url: 'URL', color: 'Color' };

export function generatorLabel(id: string): string {
  return DEFAULT_GENERATORS.find((g) => g.id === id)?.label ?? INTERNAL_LABELS[id] ?? id;
}
