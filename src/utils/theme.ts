export type TableThemeId = 'emerald' | 'crimson' | 'obsidian';

export interface TableThemeDefinition {
  id: TableThemeId;
  label: string;
  swatch: string;
  themeColor: string;
}

export const TABLE_THEMES: readonly TableThemeDefinition[] = [
  {
    id: 'emerald',
    label: 'Emerald Felt',
    swatch: '#134a37',
    themeColor: '#09281d',
  },
  {
    id: 'crimson',
    label: 'Royal Crimson',
    swatch: '#6b1223',
    themeColor: '#330811',
  },
  {
    id: 'obsidian',
    label: 'Midnight Obsidian',
    swatch: '#1b2842',
    themeColor: '#0e1627',
  },
];

const THEME_STORAGE_KEY = 'tl_table_theme';

export function getStoredTheme(): TableThemeId {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (raw === 'emerald' || raw === 'crimson' || raw === 'obsidian') {
        return raw;
      }
    }
  } catch {
    // ignore storage errors
  }
  return 'emerald';
}

export function applyTableTheme(theme: TableThemeId): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.tableTheme = theme;
    const def = TABLE_THEMES.find((t) => t.id === theme) ?? TABLE_THEMES[0];
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', def.themeColor);
    }
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    }
  } catch {
    // ignore storage errors
  }
}
