import { describe, expect, it } from 'vitest'

import { contrast, hexToOklch, luminance } from './color'
import { DEFAULT_INPUTS, type ContrastStep, type PaletteInputs } from './inputs'
import { PRESETS } from './presets'
import { BAND_ROLES, DEFAULT_TABLES, MONO_BANDS, ROLES, type PaletteTheme } from './roles'
import { STEP_GROUPS, TINT_CHROMA_CAP, checkPalette, solvePalette, type SolvedPalette } from './solver'

// The stress set: a blue, a yellow and a near-black accent, at no tint and full tint, each contrast step, in
// Color and Mono, light and dark; then every preset the same way. Every case must pass every minimum, and what
// the solver reports must be what the checks find.
// Solving is the whole cost of these sweeps, so each case is solved once per run and shared, and each sweep runs
// one accent (or the presets) per test, which keeps every test short on a loaded run.

const THEMES: readonly PaletteTheme[] = ['dark', 'light']
const CONTRASTS: readonly ContrastStep[] = [-1, 0, 1]
const STRESS_ACCENTS = ['#3b82f6', '#f5b316', '#111827']

function describeCase(inputs: PaletteInputs, theme: PaletteTheme): string {
   return `${theme} ${JSON.stringify(inputs)}`
}

function accentCases(accent: string): PaletteInputs[] {
   const cases: PaletteInputs[] = []
   for (const darkAccent of [null, accent]) {
      for (const tintHue of [Math.round(hexToOklch(accent).h), 30, 250]) {
         for (const tintStrength of [0, 100]) {
            for (const contrastStep of CONTRASTS) {
               for (const mono of [false, true]) {
                  cases.push({ accent, darkAccent, tintHue, tintStrength, contrast: contrastStep, mono })
               }
            }
         }
      }
   }
   return cases
}

function stressCases(): PaletteInputs[] {
   return STRESS_ACCENTS.flatMap(accentCases)
}

function presetCases(): PaletteInputs[] {
   return PRESETS.flatMap(preset => CONTRASTS.flatMap(contrastStep => [false, true].map(mono => ({
      ...preset.inputs, contrast: contrastStep, mono,
   }))))
}

const CASE_GROUPS: readonly { name: string; cases: PaletteInputs[] }[] = [
   ...STRESS_ACCENTS.map(accent => ({ name: `accent ${accent}`, cases: accentCases(accent) })),
   { name: 'the presets', cases: presetCases() },
]

const solvedCases = new Map<string, SolvedPalette>()

function solveOnce(inputs: PaletteInputs, theme: PaletteTheme): SolvedPalette {
   const key = describeCase(inputs, theme)
   let solved = solvedCases.get(key)
   if (solved === undefined) {
      solved = solvePalette(inputs, theme)
      solvedCases.set(key, solved)
   }
   return solved
}

describe('the default palette', () => {
   it('is the hand-checked table in both themes and both band modes', () => {
      for (const theme of THEMES) {
         expect(solvePalette(DEFAULT_INPUTS, theme).table).toEqual(DEFAULT_TABLES[theme])
         expect(solvePalette({ ...DEFAULT_INPUTS, mono: true }, theme).table).toEqual({ ...DEFAULT_TABLES[theme], ...MONO_BANDS[theme] })
      }
   })

   it('passes every check, with nothing adjusted', () => {
      for (const theme of THEMES) {
         for (const mono of [false, true]) {
            const solved = solvePalette({ ...DEFAULT_INPUTS, mono }, theme)
            expect(solved.unmet, `${theme} mono ${mono}`).toEqual([])
            expect(solved.adjustments).toEqual([])
         }
      }
   })
})

describe('the stress set', () => {
   for (const group of CASE_GROUPS) {
      it(`passes every minimum in every case, ${group.name}`, () => {
         const failures: string[] = []
         for (const inputs of group.cases) {
            for (const theme of THEMES) {
               const solved = solveOnce(inputs, theme)
               for (const check of solved.unmet) failures.push(`${describeCase(inputs, theme)}: ${check.id} ${check.ratio.toFixed(2)} on ${check.lowestOn}`)
            }
         }
         expect(failures).toEqual([])
      })
   }

   it('reports exactly what the checks find, never a pass it did not reach', () => {
      for (const inputs of [...stressCases().slice(0, 40), ...presetCases()]) {
         for (const theme of THEMES) {
            const solved = solveOnce(inputs, theme)
            expect(solved.checks).toEqual(checkPalette(solved.table, theme))
            expect(solved.unmet).toEqual(solved.checks.filter(check => !check.pass))
         }
      }
   })

   it('gives a full table of hex colors', () => {
      for (const inputs of presetCases()) {
         for (const theme of THEMES) {
            const table = solveOnce(inputs, theme).table
            expect(Object.keys(table).sort()).toEqual([...ROLES].sort())
            for (const role of ROLES) expect(table[role], role).toMatch(/^#[0-9a-f]{6}$/)
         }
      }
   })
})

describe('the solver', () => {
   it('moves a near-black accent until its label and ring read in dark', () => {
      const solved = solvePalette({ ...DEFAULT_INPUTS, accent: '#111827' }, 'dark')
      expect(contrast(solved.table.onAccent, solved.table.accentFill)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(solved.table.accentFill, solved.table.raised)).toBeGreaterThanOrEqual(3)
      expect(solved.adjustments.map(adjustment => adjustment.role)).toEqual(expect.arrayContaining(['accentFill', 'accentText']))
   })

   it('darkens a yellow accent in light until white reads on it', () => {
      const solved = solvePalette({ ...DEFAULT_INPUTS, accent: '#f5b316' }, 'light')
      expect(contrast('#ffffff', solved.table.accentFill)).toBeGreaterThanOrEqual(4.5)
      // Lightness moves, the hue stays.
      expect(Math.abs(hexToOklch(solved.table.accentFill).h - hexToOklch('#f5b316').h)).toBeLessThan(3)
   })

   it('uses the dark accent in dark only', () => {
      const inputs: PaletteInputs = { ...DEFAULT_INPUTS, accent: '#1f8a96', darkAccent: '#f08cc0' }
      expect(Math.abs(hexToOklch(solvePalette(inputs, 'dark').table.accentText).h - hexToOklch('#f08cc0').h)).toBeLessThan(3)
      expect(Math.abs(hexToOklch(solvePalette(inputs, 'light').table.accentText).h - hexToOklch('#1f8a96').h)).toBeLessThan(3)
   })

   it('keeps the tint a hint: no neutral surface past the chroma cap', () => {
      const solved = solvePalette({ ...DEFAULT_INPUTS, accent: '#d9468f', tintHue: 350, tintStrength: 100 }, 'light')
      const surfaces = [
         'frame', 'canvas', 'panel', 'raised', 'control', 'hover', 'border',
         'dialog', 'dialogSide', 'strip', 'footer', 'window', 'sheet',
      ] as const
      for (const role of surfaces) {
         expect(hexToOklch(solved.table[role]).c, role).toBeLessThan(TINT_CHROMA_CAP + 0.004)
      }
   })

   it('reports the ratio a goal it could not reach actually got, still above AA', () => {
      // High asks for 14:1 text; on the lighter dark surfaces of High that is out of reach, so text goes as far as
      // it can and the adjustment says how far.
      const solved = solvePalette({ ...DEFAULT_INPUTS, contrast: 1, tintStrength: 100, tintHue: 250 }, 'dark')
      const text = solved.adjustments.find(adjustment => adjustment.role === 'text')
      expect(text).toBeDefined()
      expect(text!.ratio).toBeGreaterThanOrEqual(4.5)
      expect(solved.unmet).toEqual([])
   })

   it('turns the band in color from the accent, and Mono into a neutral', () => {
      const color = solvePalette({ ...DEFAULT_INPUTS, accent: '#d9468f' }, 'light').table
      const mono = solvePalette({ ...DEFAULT_INPUTS, accent: '#d9468f', mono: true }, 'light').table
      expect(Math.abs(hexToOklch(color.band).h - hexToOklch('#d9468f').h)).toBeLessThan(3)
      expect(hexToOklch(mono.band).c).toBeLessThan(0.01)
      for (const role of ROLES.filter(role => !(BAND_ROLES as readonly string[]).includes(role))) {
         expect(mono[role], role).toBe(color[role])
      }
   })

   it('flags an unmet check honestly', () => {
      const broken = { ...DEFAULT_TABLES.light, muted: '#d0d0d0' }
      const failing = checkPalette(broken, 'light').filter(check => !check.pass).map(check => check.id)
      expect(failing).toContain('muted')
   })
})

describe('the surface steps', () => {
   it('give every role of a group one value in each default table', () => {
      for (const theme of THEMES) {
         for (const roles of Object.values(STEP_GROUPS[theme])) {
            const values = new Set(roles.map(role => DEFAULT_TABLES[theme][role]))
            expect(values.size, `${theme} ${roles.join(' ')}`).toBe(1)
         }
      }
   })

   it('pass in the default tables', () => {
      for (const theme of THEMES) {
         const steps = checkPalette(DEFAULT_TABLES[theme], theme).filter(check => check.id.startsWith('step'))
         expect(steps).toHaveLength(5)
         for (const step of steps) expect(step.pass, `${theme} ${step.id} ${step.ratio.toFixed(3)}`).toBe(true)
      }
   })

   it('fail when a step is inverted, even at a high ratio', () => {
      const inverted = { ...DEFAULT_TABLES.light, dialog: '#ffffff', dialogSide: '#ffffff', start: '#ffffff', frame: '#d8d8dc' }
      const failing = checkPalette(inverted, 'light').filter(check => !check.pass).map(check => check.id)
      expect(failing).toContain('stepFrontSide')
   })

   it('keep the light front white at every contrast step with no tint', () => {
      for (const contrastStep of CONTRASTS) {
         for (const mono of [false, true]) {
            const table = solvePalette({ ...DEFAULT_INPUTS, accent: '#3b82f6', contrast: contrastStep, mono }, 'light').table
            for (const role of STEP_GROUPS.light.front) expect(table[role], `${role} ${contrastStep}`).toBe('#ffffff')
         }
      }
   })

   for (const group of CASE_GROUPS) {
      it(`keep every group one value after any solve, ${group.name}`, () => {
         for (const inputs of group.cases) {
            for (const theme of THEMES) {
               const table = solveOnce(inputs, theme).table
               for (const roles of Object.values(STEP_GROUPS[theme])) {
                  expect(new Set(roles.map(role => table[role])).size, `${describeCase(inputs, theme)} ${roles[0]}`).toBe(1)
               }
            }
         }
      })

      it(`keep the inactive tab chip darker than the active tab, ${group.name}`, () => {
         for (const inputs of group.cases) {
            for (const theme of THEMES) {
               const table = solveOnce(inputs, theme).table
               expect(luminance(table.tabIdle), describeCase(inputs, theme)).toBeLessThan(luminance(table.tabActive))
            }
         }
      })

      it(`list each role at most once among the adjustments, ${group.name}`, () => {
         for (const inputs of group.cases) {
            for (const theme of THEMES) {
               const roles = solveOnce(inputs, theme).adjustments.map(adjustment => adjustment.role)
               expect(new Set(roles).size, describeCase(inputs, theme)).toBe(roles.length)
            }
         }
      })
   }
})
