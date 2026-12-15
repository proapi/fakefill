import type { StoredData } from '../shared/storage';

/** Shared state of the options page, handed to each tab. */
export interface App {
  readonly data: StoredData;
  /** Load, change, save, re-render. */
  save(change: (d: StoredData) => void): Promise<void>;
  render(): void;
  /** The row being edited; re-renders triggered by storage changes wait while it is set. */
  editing: string | null;
}
