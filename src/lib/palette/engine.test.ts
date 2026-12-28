import { describe, expect, it } from 'vitest'

import { ACCENT_TONE_SELECTORS } from './apply'
import { contrast, hexToOklch, normalizeHex, oklchToHex } from './color'
import { DEFAULT_INPUTS, isDefaultPalette, sameColors, type PaletteInputs } from './inputs'
import { PRESETS } from './presets'
import { PROTECTED_HUES, nearestSafeAccent, protectedHueClash } from './protectedHues'
import { BAND_ROLES, DEFAULT_TABLES, MONO_BANDS, ROLES, TONE_ROLES, roleVariable } from './roles'
import { decodePalette, encodePalette } from './shareString'
import { SELECTED_HOVER, SELECTED_SHARE } from './solver'

// The test runner hands a stylesheet back empty, so index.css is read from disk, from the project root.
const FILE_SYSTEM = 'node:fs'
const { readFileSync } = await import(/* @vite-ignore */ FILE_SYSTEM) as { readFileSync: (path: string, encoding: 'utf8') => string }
const PROJECT_ROOT = (globalThis as unknown as { process: { cwd: () => string } }).process.cwd()
const INDEX_CSS = readFileSync(`${PROJECT_ROOT}/src/index.css`, 'utf8')

/** The declarations of the one rule with exactly this selector, as a property map. */
function ruleValues(selector: string): Record<string, string> {
   const bare = INDEX_CSS.replace(/\/\*[\s\S]*?\*\//g, '')
   const match = Array.from(bare.matchAll(/([^{}]+)\{([^{}]*)\}/g)).find(rule => rule[1].trim() === selector)
   if (!match) throw new Error(`No rule ${selector}`)
   return Object.fromEntries(match[2].split(';').map(declaration => declaration.split(':').map(part => part.trim())).filter(pair => pair[0] !== ''))
}

// ##########
// # COLOR  #
// ##########

describe('the color math', () => {
   it('gives the WCAG 2 extremes and symmetry', () => {
      expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5)
      expect(contrast('#777777', '#777777')).toBeCloseTo(1, 5)
      expect(contrast('#0a855f', '#ffffff')).toBeCloseTo(contrast('#ffffff', '#0a855f'), 10)
   })

   it('round-trips sRGB through OKLCH', () => {
      for (const hex of ['#2dcea8', '#3b82f6', '#f5b316', '#111827', '#ffffff', '#000000', '#d9468f']) {
         const color = hexToOklch(hex)
         expect(oklchToHex(color.l, color.c, color.h)).toBe(hex)
      }
   })

   it('pulls an out-of-gamut color back into sRGB, keeping its hue', () => {
      const hex = oklchToHex(0.7, 0.4, 150)
      expect(hex).toMatch(/^#[0-9a-f]{6}$/)
      expect(Math.abs(hexToOklch(hex).h - 150)).toBeLessThan(2)
   })

   it('reads a color code with or without #, in any case, and nothing else', () => {
      expect(normalizeHex('#2DCEA8')).toBe('#2dcea8')
      expect(normalizeHex(' 2dcea8 ')).toBe('#2dcea8')
      for (const text of ['#2dcea', '#2dcea8ff', 'teal', '', '#gggggg']) expect(normalizeHex(text), text).toBeNull()
   })
})

// #########
// # ROLES #
// #########

describe('the default tables', () => {
   it('are index.css, role for role, in both themes and both tones', () => {
      const dark = ruleValues('@theme static')
      const light = ruleValues('html[data-theme="light"]')
      const darkAccent = { ...dark, ...ruleValues(ACCENT_TONE_SELECTORS.dark) }
      const lightAccent = { ...light, ...ruleValues(ACCENT_TONE_SELECTORS.light) }
      for (const role of ROLES) {
         expect(DEFAULT_TABLES.dark.neutral[role], role).toBe(dark[roleVariable(role)])
         expect(DEFAULT_TABLES.light.neutral[role], role).toBe(light[roleVariable(role)])
         expect(DEFAULT_TABLES.dark.accent[role], role).toBe(darkAccent[roleVariable(role)])
         expect(DEFAULT_TABLES.light.accent[role], role).toBe(lightAccent[roleVariable(role)])
      }
   })

   it('give the Accent tint rules only the roles the tone changes, and the selected tints the checks\' shares', () => {
      expect(Object.keys(ruleValues(ACCENT_TONE_SELECTORS.dark)).sort()).toEqual(TONE_ROLES.dark.map(roleVariable).sort())
      expect(Object.keys(ruleValues(ACCENT_TONE_SELECTORS.light)).sort()).toEqual(TONE_ROLES.light.map(roleVariable).sort())
      expect(ruleValues('@theme static')['--color-selected']).toContain(`${SELECTED_SHARE.dark * 100}%`)
      expect(ruleValues('html[data-theme="light"]')['--color-selected']).toContain(`${SELECTED_SHARE.light * 100}%`)
      for (const [theme, selector] of [['dark', '@theme static'], ['light', 'html[data-theme="light"]']] as const) {
         const { share, over } = SELECTED_HOVER[theme]
         expect(ruleValues(selector)['--color-selected-hover'], theme).toBe(`color-mix(in srgb, var(--color-accent-fill) ${share * 100}%, var(${roleVariable(over)}))`)
      }
   })

   it('carry the Mono band index.css gives html[data-band="mono"]', () => {
      const monoRule = (selector: string) => Object.fromEntries(BAND_ROLES.map(role => [role, ruleValues(selector)[roleVariable(role)]]))
      expect(monoRule('html[data-band="mono"]')).toEqual(MONO_BANDS.dark)
      expect(monoRule('html[data-theme="light"][data-band="mono"]')).toEqual(MONO_BANDS.light)
   })

   it('give the paper marks the light template blue and the light accent', () => {
      expect(INDEX_CSS.match(/--paper-template:\s*(#[0-9a-f]{6})/)?.[1]).toBe(DEFAULT_TABLES.light.neutral.template)
      expect(INDEX_CSS.match(/--paper-accent:\s*(#[0-9a-f]{6})/)?.[1]).toBe(DEFAULT_TABLES.light.neutral.accentFill)
   })

   it('name their custom properties in kebab case', () => {
      expect(roleVariable('panelHead')).toBe('--color-panel-head')
      expect(roleVariable('tabIdleHover')).toBe('--color-tab-idle-hover')
      expect(roleVariable('frame')).toBe('--color-frame')
   })
})

// ##########
// # INPUTS #
// ##########

describe('the inputs', () => {
   it('count Mint at any tint hue and band mode as the default', () => {
      expect(isDefaultPalette(DEFAULT_INPUTS)).toBe(true)
      expect(isDefaultPalette({ ...DEFAULT_INPUTS, tintHue: 20, mono: true })).toBe(true)
      expect(isDefaultPalette({ ...DEFAULT_INPUTS, contrast: 1 })).toBe(false)
      expect(isDefaultPalette({ ...DEFAULT_INPUTS, darkAccent: '#3fe0b8' })).toBe(false)
   })

   it('are not the default once the accent tint is on, and the tint counts as a different color', () => {
      expect(isDefaultPalette({ ...DEFAULT_INPUTS, accentTint: true })).toBe(false)
      expect(sameColors(DEFAULT_INPUTS, { ...DEFAULT_INPUTS, accentTint: true })).toBe(false)
   })

   it('match a preset whatever the band mode, and the hue only when there is a tint', () => {
      const sage = PRESETS.find(preset => preset.id === 'sage')!.inputs
      expect(sameColors(sage, { ...sage, mono: true } as PaletteInputs)).toBe(true)
      expect(sameColors(sage, { ...sage, tintHue: 10 })).toBe(false)
      expect(sameColors(DEFAULT_INPUTS, { ...DEFAULT_INPUTS, tintHue: 10 })).toBe(true)
   })

   it('make Mint the first preset and the default', () => {
      expect(PRESETS[0].id).toBe('mint')
      expect(isDefaultPalette({ ...PRESETS[0].inputs, mono: false })).toBe(true)
   })
})

// ################
// # SHARE STRING #
// ################

describe('the share string', () => {
   it('writes the drawn format, with .m for Mono and .t for the accent tint', () => {
      expect(encodePalette(DEFAULT_INPUTS)).toBe('dmp1.2dcea8.-.170.0.0')
      expect(encodePalette({ accent: '#1f8a96', darkAccent: '#3fb8c4', tintHue: 210, tintStrength: 50, contrast: 0, mono: true, accentTint: false }))
         .toBe('dmp1.1f8a96.3fb8c4.210.50.0.m')
      expect(encodePalette({ ...DEFAULT_INPUTS, accentTint: true })).toBe('dmp1.2dcea8.-.170.0.0.t')
      expect(encodePalette({ ...DEFAULT_INPUTS, mono: true, accentTint: true })).toBe('dmp1.2dcea8.-.170.0.0.m.t')
      expect(encodePalette({ ...DEFAULT_INPUTS, contrast: -1 })).toBe('dmp1.2dcea8.-.170.0.-100')
   })

   it('round-trips every preset at every contrast step, band mode and tone', () => {
      for (const preset of PRESETS) {
         for (const contrastStep of [-1, 0, 1] as const) {
            for (const mono of [false, true]) {
               for (const accentTint of [false, true]) {
                  const inputs: PaletteInputs = { ...preset.inputs, contrast: contrastStep, mono, accentTint }
                  expect(decodePalette(encodePalette(inputs))).toEqual(inputs)
               }
            }
         }
      }
   })

   it('reads the mockup example and upper case, and turns Mono on from .m', () => {
      expect(decodePalette('dmp1.d9468f.-.350.45.0')).toEqual({
         accent: '#d9468f', darkAccent: null, tintHue: 350, tintStrength: 45, contrast: 0, mono: false, accentTint: false,
      })
      expect(decodePalette('  dmp1.1F8A96.3FB8C4.210.50.100.m ')?.mono).toBe(true)
      expect(decodePalette('dmp1.1F8A96.3FB8C4.210.50.100.m')?.accent).toBe('#1f8a96')
   })

   it('reads an old string, with no tone mark, as Neutral gray, and turns the accent tint on from .t', () => {
      expect(decodePalette('dmp1.d9468f.-.350.45.0.m')?.accentTint).toBe(false)
      expect(decodePalette('dmp1.d9468f.-.350.45.0.t')).toEqual({
         accent: '#d9468f', darkAccent: null, tintHue: 350, tintStrength: 45, contrast: 0, mono: false, accentTint: true,
      })
      expect(decodePalette('dmp1.d9468f.-.350.45.0.m.t')).toMatchObject({ mono: true, accentTint: true })
   })

   it('rejects a malformed string', () => {
      const malformed = [
         '', 'dmp1', 'dmp2.2dcea8.-.170.0.0', 'DMP1.2dcea8.-.170.0.0', 'dmp1.2dcea8.-.170.0', 'dmp1.2dcea8.-.170.0.0.m.m', 'dmp1.2dcea8.-.170.0.0.t.m', 'dmp1.2dcea8.-.170.0.0.t.t', 'dmp1.2dcea8.-.170.0.0.m.t.t',
         'dmp1.2dcea8.-.170.0.0.x', 'dmp1.2dcea.-.170.0.0', 'dmp1.#2dcea8.-.170.0.0', 'dmp1.2dcea8.none.170.0.0',
         'dmp1.2dcea8.-.360.0.0', 'dmp1.2dcea8.-.-1.0.0', 'dmp1.2dcea8.-.170.101.0', 'dmp1.2dcea8.-.170.0.50',
         'dmp1.2dcea8.-.170.0.200', 'dmp1.2dcea8.-.17.5.0.0', 'dmp1.2dcea8.-.1e2.0.0', 'dmp1.2dcea8.-.070.0.0',
         'dmp1.2dcea8.-.170..0', 'dmp1.2dcea8.-.170.0.-0', 'dmp1,2dcea8,-,170,0,0', 'dmp1.2dcea8.-.170.0.0.',
      ]
      for (const text of malformed) expect(decodePalette(text), text).toBeNull()
   })
})

// ##################
// # PROTECTED HUES #
// ##################

describe('the protected hues', () => {
   it('flags an accent near the template blue, the data violet, the overflow amber and the error red', () => {
      expect(protectedHueClash('#3b82f6')?.id).toBe('template')
      expect(protectedHueClash('#8b5cf6')?.id).toBe('data')
      expect(protectedHueClash('#f59e0b')?.id).toBe('overflow')
      expect(protectedHueClash('#dc2626')?.id).toBe('red')
   })

   it('lets the presets and a near-gray accent through', () => {
      for (const preset of PRESETS) expect(protectedHueClash(preset.inputs.accent), preset.id).toBeNull()
      // A gray-blue reads as gray whatever its hue.
      expect(protectedHueClash('#7c8798')).toBeNull()
   })

   it('offers a nearest safe hue that really is safe, after rounding to a color code', () => {
      for (let hue = 0; hue < 360; hue += 3) {
         const hex = oklchToHex(0.62, 0.14, hue)
         const safe = nearestSafeAccent(hex)
         expect(protectedHueClash(safe), `${hue} ${hex} -> ${safe}`).toBeNull()
         if (protectedHueClash(hex) === null) expect(safe).toBe(hex)
      }
   })

   it('moves the hue only as far as the edge of the nearest range', () => {
      const blue = '#3b82f6'
      const safe = hexToOklch(nearestSafeAccent(blue)).h
      const template = PROTECTED_HUES.find(entry => entry.id === 'template')!
      expect(Math.abs(safe - (template.hue - template.range))).toBeLessThan(3)
   })
})
