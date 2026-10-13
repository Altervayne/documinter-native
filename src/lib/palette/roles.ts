/*
 * The app's color roles and their hand-checked default values, the same as the `@theme static` block of
 * src/index.css (dark), its html[data-theme="light"] rule and the two Mono rules (`roles.test.ts` keeps them
 * equal). The palette solver starts from these tables: they are its lightness ladder, and with the default
 * inputs they are the palette itself. The surface steps (front, light grey, grey, canvas) are grouped per theme in
 * `STEP_GROUPS` (solver.ts): every role of a group carries one value here, and the solver moves a group as one.
 */

// #########
// # TYPES #
// #########

export type PaletteTheme = 'dark' | 'light'

export const ROLES = [
   'frame', 'canvas', 'start', 'panel', 'panelHead', 'dialog', 'dialogSide', 'strip', 'footer', 'window', 'sheet',
   'raised', 'control', 'hover', 'border',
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
      frame: '#2a2b2f', canvas: '#161719', start: '#161719', panel: '#1f2023', panelHead: '#2a2b2f',
      dialog: '#242528', dialogSide: '#242528', strip: '#2a2b2f', footer: '#2a2b2f', window: '#1f2023', sheet: '#1f2023',
      raised: '#2a2b2f', control: '#2b2d31', hover: '#313337', border: '#323438',
      text: '#e8e9eb', muted: '#a1a4a9', faint: '#7b7e84',
      accentFill: '#2dcea8', accentText: '#2dcea8', onAccent: '#0a0f0d',
      band: '#13493a', bandText: '#e8f5ef', bandMuted: '#b3d6c8', bandHover: '#1a5746', bandBorder: '#245e4d',
      tabActive: '#2a2b2f', tabIdle: '#18191b', tabIdleText: '#b4b7bc', tabIdleHover: '#202124',
      green: '#86efac', yellow: '#fcd34d', red: '#f87171', data: '#c4a1ff', template: '#6ea8fe', onTemplate: '#0a0f0d',
   },
   light: {
      frame: '#ffffff', canvas: '#e4e4e8', start: '#f7f7f9', panel: '#f0f0f3', panelHead: '#ffffff',
      dialog: '#f7f7f9', dialogSide: '#f7f7f9', strip: '#ffffff', footer: '#ffffff', window: '#f0f0f3', sheet: '#ffffff',
      raised: '#ffffff', control: '#ffffff', hover: '#e6e6ea', border: '#e0e0e4',
      text: '#1b1c1f', muted: '#5c6067', faint: '#80848b',
      accentFill: '#0a855f', accentText: '#066c4c', onAccent: '#ffffff',
      band: '#0b6b4f', bandText: '#ffffff', bandMuted: '#d3ebe1', bandHover: '#095e45', bandBorder: '#2d8268',
      tabActive: '#ffffff', tabIdle: '#d0d2d6', tabIdleText: '#3a3d43', tabIdleHover: '#dadce0',
      green: '#166534', yellow: '#92400e', red: '#b91c1c', data: '#7c3aed', template: '#1d4ed8', onTemplate: '#ffffff',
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
