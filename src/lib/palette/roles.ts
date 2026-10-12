/*
 * The app's color roles and their hand-checked default values, the same as the `@theme static` block of
 * src/index.css (dark), its html[data-theme="light"] rule and the two Mono rules (`roles.test.ts` keeps them
 * equal). The palette solver starts from these tables: they are its lightness ladder, and with the default
 * inputs they are the palette itself.
 */

// #########
// # TYPES #
// #########

export type PaletteTheme = 'dark' | 'light'

export const ROLES = [
   'frame', 'canvas', 'start', 'panel', 'panelHead', 'raised', 'control', 'hover', 'border',
   'text', 'muted', 'faint',
   'accentFill', 'accentText', 'onAccent',
   'band', 'bandText', 'bandMuted', 'bandHover', 'bandBorder',
   'tabActive', 'tabIdle', 'tabIdleText', 'tabIdleHover',
   'green', 'yellow', 'red', 'data', 'template', 'onTemplate',
] as const

export type Role = typeof ROLES[number]

export type RoleTable = Record<Role, string>

/** The five roles Mono changes. */
export const BAND_ROLES = ['band', 'bandText', 'bandMuted', 'bandHover', 'bandBorder'] as const satisfies readonly Role[]

export type BandRole = typeof BAND_ROLES[number]

// ##########
// # TABLES #
// ##########

export const DEFAULT_TABLES: Record<PaletteTheme, RoleTable> = {
   dark: {
      frame: '#1a1b1d', canvas: '#161719', start: '#161719', panel: '#1f2023', panelHead: '#1f2023',
      raised: '#2a2b2f', control: '#2b2d31', hover: '#2f3135', border: '#323438',
      text: '#e8e9eb', muted: '#a1a4a9', faint: '#7b7e84',
      accentFill: '#2dcea8', accentText: '#2dcea8', onAccent: '#0a0f0d',
      band: '#13493a', bandText: '#e8f5ef', bandMuted: '#b3d6c8', bandHover: '#1a5746', bandBorder: '#245e4d',
      tabActive: '#1f2023', tabIdle: '#2e3034', tabIdleText: '#b4b7bc', tabIdleHover: '#36383c',
      green: '#86efac', yellow: '#fcd34d', red: '#f87171', data: '#c4a1ff', template: '#6ea8fe', onTemplate: '#0a0f0d',
   },
   light: {
      frame: '#f3f3f5', canvas: '#e8e8eb', start: '#f6f6f8', panel: '#ffffff', panelHead: '#ffffff',
      raised: '#ffffff', control: '#f1f1f3', hover: '#ebebee', border: '#e0e0e4',
      text: '#1b1c1f', muted: '#5c6067', faint: '#80848b',
      accentFill: '#0a855f', accentText: '#066c4c', onAccent: '#ffffff',
      band: '#0b6b4f', bandText: '#ffffff', bandMuted: '#d3ebe1', bandHover: '#095e45', bandBorder: '#2d8268',
      tabActive: '#ffffff', tabIdle: '#d0d2d6', tabIdleText: '#3a3d43', tabIdleHover: '#dadce0',
      green: '#166534', yellow: '#92400e', red: '#b91c1c', data: '#7c3aed', template: '#2563eb', onTemplate: '#ffffff',
   },
}

/** Mono: the band without hue, the darkest neutral of each theme. */
export const MONO_BANDS: Record<PaletteTheme, Record<BandRole, string>> = {
   dark:  { band: '#121315', bandText: '#e8e9eb', bandMuted: '#a1a4a9', bandHover: '#222326', bandBorder: '#2e3034' },
   light: { band: '#44474d', bandText: '#ffffff', bandMuted: '#d3d6da', bandHover: '#3a3d42', bandBorder: '#5d6067' },
}

/** The hand-checked table of a theme, with the Mono band over it when asked. */
export function defaultTable(theme: PaletteTheme, mono: boolean): RoleTable {
   return mono ? { ...DEFAULT_TABLES[theme], ...MONO_BANDS[theme] } : { ...DEFAULT_TABLES[theme] }
}

/** The custom property a role is stored in: `panelHead` is `--color-panel-head`. */
export function roleVariable(role: Role): string {
   return `--color-${role.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)}`
}
