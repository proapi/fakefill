/** The WebExtension API object: Safari exposes both `browser` and `chrome`; both return promises. */
export const api: typeof chrome = (globalThis as { browser?: typeof chrome }).browser ?? (globalThis as { chrome?: typeof chrome }).chrome!;
