/*
 * The app's color roles and their hand-checked default values, the same as the `@theme static` block of
 * src/index.css (dark), its html[data-theme="light"] rule, the two Accent tint rules and the two Mono rules
 * (`engine.test.ts` keeps them equal). The palette solver starts from these tables: they are its lightness ladder,
 * and with the default inputs they are the palette itself. The surface steps are grouped per theme in `STEP_GROUPS`
 * (solver.ts); the solver moves a group as one.
 */

// -- Type Imports --
import type { SurfaceTone } from '../appSettings'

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

const NEUTRAL_DARK: RoleTable = {
   frame: '#2a2b2f', canvas: '#161719', start: '#161719', panel: '#1f2023', panelHead: '#2a2b2f',
   dialog: '#242528', dialogSide: '#242528', strip: '#2a2b2f', footer: '#2a2b2f', window: '#1f2023', sheet: '#1f2023',
   raised: '#2a2b2f', control: '#2b2d31', hover: '#313337', border: '#323438',
   text: '#e8e9eb', muted: '#a8abb0', faint: '#7b7e84',
   accentFill: '#2dcea8', accentText: '#2dcea8', onAccent: '#0a0f0d',
   band: '#13493a', bandText: '#e8f5ef', bandMuted: '#b3d6c8', bandHover: '#1a5746', bandBorder: '#245e4d',
   tabActive: '#2a2b2f', tabIdle: '#18191b', tabIdleText: '#b4b7bc', tabIdleHover: '#202124',
   green: '#86efac', yellow: '#fcd34d', red: '#f87171', data: '#c4a1ff', template: '#6ea8fe', onTemplate: '#0a0f0d',
}

const NEUTRAL_LIGHT: RoleTable = {
   frame: '#ffffff', canvas: '#e4e4e8', start: '#f7f7f9', panel: '#ffffff', panelHead: '#f6f6f8',
   dialog: '#ffffff', dialogSide: '#f6f6f8', strip: '#f6f6f8', footer: '#f6f6f8', window: '#ffffff', sheet: '#ffffff',
   raised: '#ffffff', control: '#f0f1f4', hover: '#e6e8ec', border: '#d6d8de',
   text: '#1b1c1f', muted: '#5c6067', faint: '#80848b',
   accentFill: '#0a855f', accentText: '#066c4c', onAccent: '#ffffff',
   band: '#0b6b4f', bandText: '#ffffff', bandMuted: '#d3ebe1', bandHover: '#095e45', bandBorder: '#2d8268',
   tabActive: '#ffffff', tabIdle: '#d0d2d6', tabIdleText: '#3a3d43', tabIdleHover: '#dadce0',
   green: '#166534', yellow: '#92400e', red: '#b91c1c', data: '#7c3aed', template: '#1d4ed8', onTemplate: '#ffffff',
}

/** Per theme and surface tone. Accent tint is Neutral gray with the bars, fields, hover and hairlines leaned to the
 *  accent's hue. */
export const DEFAULT_TABLES: Record<PaletteTheme, Record<SurfaceTone, RoleTable>> = {
   dark: {
      neutral: NEUTRAL_DARK,
      accent: {
         ...NEUTRAL_DARK,
         frame: '#242c29', raised: '#242c29', tabActive: '#242c29', panelHead: '#242c29', strip: '#242c29', footer: '#242c29',
         dialogSide: '#1f2623', control: '#242f2b', hover: '#293431', border: '#293732',
      },
   },
   light: {
      neutral: NEUTRAL_LIGHT,
      accent: {
         ...NEUTRAL_LIGHT,
         panelHead: '#f5f7f6', dialogSide: '#f5f7f6', strip: '#f5f7f6', footer: '#f5f7f6',
         control: '#ebf1ee', hover: '#e3e9e6', border: '#c9d6d0',
      },
   },
}

/** The roles Accent tint changes in each theme; every other role is the same in both tones. */
export const TONE_ROLES: Record<PaletteTheme, readonly Role[]> = {
   dark:  ['frame', 'raised', 'tabActive', 'panelHead', 'strip', 'footer', 'dialogSide', 'control', 'hover', 'border'],
   light: ['panelHead', 'dialogSide', 'strip', 'footer', 'control', 'hover', 'border'],
}

/** Mono: the band without hue, the darkest neutral of each theme. */
export const MONO_BANDS: Record<PaletteTheme, Record<BandRole, string>> = {
   dark:  { band: '#121315', bandText: '#e8e9eb', bandMuted: '#a1a4a9', bandHover: '#222326', bandBorder: '#2e3034' },
   light: { band: '#44474d', bandText: '#ffffff', bandMuted: '#d3d6da', bandHover: '#3a3d42', bandBorder: '#5d6067' },
}

/** The hand-checked table of a theme and tone, with the Mono band over it when asked. */
export function defaultTable(theme: PaletteTheme, tone: SurfaceTone, mono: boolean): RoleTable {
   const table = DEFAULT_TABLES[theme][tone]
   return mono ? { ...table, ...MONO_BANDS[theme] } : { ...table }
}

/** The custom property a role is stored in: `panelHead` is `--color-panel-head`. */
export function roleVariable(role: Role): string {
   return `--color-${role.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)}`
}
