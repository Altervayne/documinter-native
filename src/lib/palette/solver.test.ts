import { describe, expect, it } from 'vitest'

import { contrast, hexToOklch, luminance, mixHex } from './color'
import { DEFAULT_INPUTS, type ContrastStep, type PaletteInputs } from './inputs'
import { PRESETS } from './presets'
import { PROTECTED_MIN_CHROMA } from './protectedHues'
import { BAND_ROLES, DEFAULT_TABLES, MONO_BANDS, ROLES, TONE_ROLES, type PaletteTheme, type Role } from './roles'
import { SELECTED_SHARE, STEP_FLOORS, STEP_GROUPS, TINT_CHROMA_CAP, checkPalette, solvePalette, type SolvedPalette } from './solver'

// -- Type Imports --
import type { SurfaceTone } from '../appSettings'

// The stress set: ordinary and extreme accents (white, black, the pure hues), at no tint and full tint, each contrast
// step, in Color and Mono, light and dark, Neutral gray and Accent tint; then every preset the same way. Every case
// must pass every minimum, and what the solver reports must be what the checks find.
// Solving is the whole cost of these sweeps, so each case is solved once per run and shared, and each sweep runs
// one accent (or the presets) in one tone per test, which keeps every test short on a loaded run.

const THEMES: readonly PaletteTheme[] = ['dark', 'light']
const TONES: readonly SurfaceTone[] = ['neutral', 'accent']
const CONTRASTS: readonly ContrastStep[] = [-1, 0, 1]
const STRESS_ACCENTS = ['#3b82f6', '#f5b316', '#111827', '#ffffff', '#000000', '#ffff00', '#ff0000', '#0000ff']

function describeCase(inputs: PaletteInputs, theme: PaletteTheme, tone: SurfaceTone): string {
   return `${theme} ${tone} ${JSON.stringify(inputs)}`
}

function accentCases(accent: string): PaletteInputs[] {
   const cases: PaletteInputs[] = []
   for (const darkAccent of [null, accent]) {
      for (const tintHue of [Math.round(hexToOklch(accent).h), 30, 110, 250]) {
         for (const tintStrength of [0, 100]) {
            for (const contrastStep of CONTRASTS) {
               for (const mono of [false, true]) {
                  cases.push({ accent, darkAccent, tintHue, tintStrength, contrast: contrastStep, mono, accentTint: false })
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

const CASE_GROUPS: readonly { name: string; tone: SurfaceTone; cases: PaletteInputs[] }[] = TONES.flatMap(tone => [
   ...STRESS_ACCENTS.map(accent => ({ name: `accent ${accent}, ${tone}`, tone, cases: accentCases(accent) })),
   { name: `the presets, ${tone}`, tone, cases: presetCases() },
])

const solvedCases = new Map<string, SolvedPalette>()

/** Solves with the surface tone the test names: the tone is the `accentTint` input. */
function solveInTone(inputs: PaletteInputs, theme: PaletteTheme, tone: SurfaceTone): SolvedPalette {
   return solvePalette({ ...inputs, accentTint: tone === 'accent' }, theme)
}

function solveOnce(inputs: PaletteInputs, theme: PaletteTheme, tone: SurfaceTone): SolvedPalette {
   const key = describeCase(inputs, theme, tone)
   let solved = solvedCases.get(key)
   if (solved === undefined) {
      solved = solveInTone(inputs, theme, tone)
      solvedCases.set(key, solved)
   }
   return solved
}

/** The roles of a step group that carry one value: the whole group, or under Accent tint the leaned roles and the
 *  others apart. */
function valueSets(roles: readonly Role[], theme: PaletteTheme, tone: SurfaceTone): Role[][] {
   if (tone === 'neutral') return [[...roles]]
   const leaned = roles.filter(role => TONE_ROLES[theme].includes(role))
   const others = roles.filter(role => !TONE_ROLES[theme].includes(role))
   return [leaned, others].filter(set => set.length > 0)
}

/** The largest sRGB channel difference between two colors, 0 to 255. */
function channelDistance(first: string, second: string): number {
   return Math.max(...[1, 3, 5].map(start => Math.abs(parseInt(first.slice(start, start + 2), 16) - parseInt(second.slice(start, start + 2), 16))))
}

describe('the default palette', () => {
   it('is the hand-checked table in both themes, both tones and both band modes', () => {
      for (const theme of THEMES) {
         for (const tone of TONES) {
            expect(solveInTone(DEFAULT_INPUTS, theme, tone).table).toEqual(DEFAULT_TABLES[theme][tone])
            expect(solveInTone({ ...DEFAULT_INPUTS, mono: true }, theme, tone).table).toEqual({ ...DEFAULT_TABLES[theme][tone], ...MONO_BANDS[theme] })
         }
      }
   })

   it('passes every check, with nothing adjusted', () => {
      for (const theme of THEMES) {
         for (const tone of TONES) {
            for (const mono of [false, true]) {
               const solved = solveInTone({ ...DEFAULT_INPUTS, mono }, theme, tone)
               expect(solved.unmet, `${theme} ${tone} mono ${mono}`).toEqual([])
               expect(solved.adjustments).toEqual([])
            }
         }
      }
   })

   it('is the same in both tones but for the roles Accent tint changes', () => {
      for (const theme of THEMES) {
         const changed = ROLES.filter(role => DEFAULT_TABLES[theme].neutral[role] !== DEFAULT_TABLES[theme].accent[role])
         expect([...changed].sort(), theme).toEqual([...TONE_ROLES[theme]].sort())
      }
   })
})

describe('the stress set', () => {
   for (const group of CASE_GROUPS) {
      it(`passes every minimum in every case, ${group.name}`, () => {
         const failures: string[] = []
         for (const inputs of group.cases) {
            for (const theme of THEMES) {
               const solved = solveOnce(inputs, theme, group.tone)
               for (const check of solved.unmet) failures.push(`${describeCase(inputs, theme, group.tone)}: ${check.id} ${check.ratio.toFixed(2)} on ${check.lowestOn}`)
            }
         }
         expect(failures).toEqual([])
      })
   }

   it('reports exactly what the checks find, never a pass it did not reach', () => {
      for (const inputs of [...stressCases().slice(0, 40), ...presetCases()]) {
         for (const theme of THEMES) {
            for (const tone of TONES) {
               const solved = solveOnce(inputs, theme, tone)
               expect(solved.checks).toEqual(checkPalette(solved.table, theme))
               expect(solved.unmet).toEqual(solved.checks.filter(check => !check.pass))
            }
         }
      }
   })

   it('gives a full table of hex colors', () => {
      for (const inputs of presetCases()) {
         for (const theme of THEMES) {
            for (const tone of TONES) {
               const table = solveOnce(inputs, theme, tone).table
               expect(Object.keys(table).sort()).toEqual([...ROLES].sort())
               for (const role of ROLES) expect(table[role], role).toMatch(/^#[0-9a-f]{6}$/)
            }
         }
      }
   })
})

describe('Accent tint', () => {
   it('leans nothing with a gray or black accent: the table is Neutral gray within rounding', () => {
      for (const accent of ['#808080', '#000000']) {
         for (const tintStrength of [0, 100]) {
            for (const contrastStep of CONTRASTS) {
               const inputs: PaletteInputs = { ...DEFAULT_INPUTS, accent, tintHue: 30, tintStrength, contrast: contrastStep }
               for (const theme of THEMES) {
                  const neutral = solveInTone(inputs, theme, 'neutral').table
                  const leaned = solveInTone(inputs, theme, 'accent')
                  expect(leaned.unmet, describeCase(inputs, theme, 'accent')).toEqual([])
                  for (const role of ROLES) {
                     expect(channelDistance(leaned.table[role], neutral[role]), `${describeCase(inputs, theme, 'accent')} ${role}`).toBeLessThanOrEqual(1)
                  }
               }
            }
         }
      }
   })

   it('leans the fields, hairlines and the tone\'s surface step to a blue accent, and nothing else', () => {
      const inputs: PaletteInputs = { ...DEFAULT_INPUTS, accent: '#3b82f6' }
      const accentHue = hexToOklch('#3b82f6').h
      for (const theme of THEMES) {
         const neutral = solveInTone(inputs, theme, 'neutral').table
         const leaned = solveInTone(inputs, theme, 'accent').table
         for (const role of TONE_ROLES[theme]) {
            const color = hexToOklch(leaned[role])
            // The page is so light that its lean is a trace: rounding to hex moves its hue further.
            const isPage = theme === 'light' && STEP_GROUPS.light.page.includes(role)
            expect(color.c, `${theme} ${role}`).toBeGreaterThan(isPage ? 0.002 : 0.005)
            expect(Math.abs(color.h - accentHue), `${theme} ${role} ${leaned[role]}`).toBeLessThan(isPage ? 30 : 15)
            expect(hexToOklch(neutral[role]).c, `${theme} ${role}`).toBeLessThan(0.002)
         }
         const surfaces = Object.values(STEP_GROUPS[theme]).flat()
         for (const role of surfaces.filter(role => !TONE_ROLES[theme].includes(role))) expect(leaned[role], `${theme} ${role}`).toBe(neutral[role])
      }
   })

   // The rule binds the lean only: an accent that reads as gray tints neither the field nor the selected row, and the
   // neutral tint, which colors every gray in both tones, comes on top.
   it('keeps a field\'s chroma under half the selected row\'s, with an accent that reads as a color', () => {
      const accents = [DEFAULT_INPUTS.accent, ...STRESS_ACCENTS].filter(accent => hexToOklch(accent).c >= PROTECTED_MIN_CHROMA)
      for (const accent of accents) {
         for (const theme of THEMES) {
            const table = solveInTone({ ...DEFAULT_INPUTS, accent }, theme, 'accent').table
            const selected = mixHex(table.panel, table.accentFill, SELECTED_SHARE[theme])
            expect(hexToOklch(table.control).c, `${theme} ${accent} ${table.control} ${selected}`).toBeLessThan(hexToOklch(selected).c / 2)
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
      const broken = { ...DEFAULT_TABLES.light.neutral, muted: '#d0d0d0' }
      const failing = checkPalette(broken, 'light').filter(check => !check.pass).map(check => check.id)
      expect(failing).toContain('muted')
   })

   it('checks muted on a selected row and its hover, and lifts it there in dark', () => {
      const darkened = { ...DEFAULT_TABLES.dark.neutral, muted: '#a1a4a9' }
      const failing = checkPalette(darkened, 'dark').filter(check => !check.pass).map(check => check.id)
      expect(failing).toEqual(['mutedSelected', 'mutedSelectedHover'])
      const solved = solveInTone({ ...DEFAULT_INPUTS, tintStrength: 25 }, 'dark', 'accent')
      for (const id of ['mutedSelected', 'mutedSelectedHover']) expect(solved.checks.find(check => check.id === id)!.ratio, id).toBeGreaterThanOrEqual(4.5)
   })
})

describe('the surface steps', () => {
   it('give every role of a group one value in each default table, Accent tint\'s leaned roles apart', () => {
      for (const theme of THEMES) {
         for (const tone of TONES) {
            for (const roles of Object.values(STEP_GROUPS[theme])) {
               for (const set of valueSets(roles, theme, tone)) {
                  const values = new Set(set.map(role => DEFAULT_TABLES[theme][tone][role]))
                  expect(values.size, `${theme} ${tone} ${set.join(' ')}`).toBe(1)
               }
            }
         }
      }
   })

   it('pass in the default tables', () => {
      for (const theme of THEMES) {
         for (const tone of TONES) {
            const steps = checkPalette(DEFAULT_TABLES[theme][tone], theme).filter(check => check.id.startsWith('step'))
            expect(steps).toHaveLength(8)
            for (const step of steps) expect(step.pass, `${theme} ${tone} ${step.id} ${step.ratio.toFixed(3)}`).toBe(true)
         }
      }
   })

   it('go lighter as a surface gets closer, and toward the text for a field, a hover and a hairline', () => {
      for (const theme of THEMES) {
         for (const tone of TONES) {
            const table = DEFAULT_TABLES[theme][tone]
            const { front, dialog, page, canvas } = STEP_GROUPS[theme]
            const closestFirst = [front, dialog, page, canvas].map(roles => roles.map(role => luminance(table[role])))
            for (let index = 1; index < closestFirst.length; index++) {
               expect(Math.min(...closestFirst[index - 1]), `${theme} ${tone} ${index}`).toBeGreaterThan(Math.max(...closestFirst[index]))
            }
            const direction = theme === 'light' ? -1 : 1
            for (const [role, surface] of [['control', 'raised'], ['control', 'panel'], ['hover', 'control'], ['border', 'raised']] as const) {
               expect((luminance(table[role]) - luminance(table[surface])) * direction, `${theme} ${tone} ${role} on ${surface}`).toBeGreaterThan(0)
            }
         }
      }
   })

   it('hold a field at 1.08 and a hairline at 1.3 on a raised surface, in both themes', () => {
      for (const theme of THEMES) {
         expect(STEP_FLOORS[theme].fieldOffFront, theme).toBeGreaterThanOrEqual(1.08)
         expect(STEP_FLOORS[theme].borderOffFront, theme).toBeGreaterThanOrEqual(1.3)
         const { raised } = DEFAULT_TABLES[theme].neutral
         const flat = { ...DEFAULT_TABLES[theme].neutral, control: raised, border: raised }
         const failing = checkPalette(flat, theme).filter(check => !check.pass).map(check => check.id)
         expect(failing, theme).toEqual(expect.arrayContaining(['stepFieldRaised', 'stepBorderRaised']))
      }
   })

   it('fail when a step is inverted, even at a high ratio', () => {
      const inverted = { ...DEFAULT_TABLES.light.neutral, panel: '#c8c8cc', window: '#c8c8cc' }
      const failing = checkPalette(inverted, 'light').filter(check => !check.pass).map(check => check.id)
      expect(failing).toContain('stepPageCanvas')
      const darkInverted = { ...DEFAULT_TABLES.dark.neutral, dialog: '#3a3b3f', dialogSide: '#3a3b3f' }
      expect(checkPalette(darkInverted, 'dark').filter(check => !check.pass).map(check => check.id)).toContain('stepFrontDialog')
   })

   it('keep the light front white at every contrast step with no tint', () => {
      for (const tone of TONES) {
         for (const contrastStep of CONTRASTS) {
            for (const mono of [false, true]) {
               const table = solveInTone({ ...DEFAULT_INPUTS, accent: '#3b82f6', contrast: contrastStep, mono }, 'light', tone).table
               for (const role of STEP_GROUPS.light.front) expect(table[role], `${tone} ${role} ${contrastStep}`).toBe('#ffffff')
            }
         }
      }
   })

   for (const group of CASE_GROUPS) {
      it(`keep every group one value after any solve, ${group.name}`, () => {
         for (const inputs of group.cases) {
            for (const theme of THEMES) {
               const table = solveOnce(inputs, theme, group.tone).table
               for (const roles of Object.values(STEP_GROUPS[theme])) {
                  for (const set of valueSets(roles, theme, group.tone)) {
                     expect(new Set(set.map(role => table[role])).size, `${describeCase(inputs, theme, group.tone)} ${set[0]}`).toBe(1)
                  }
               }
            }
         }
      })

      it(`keep the inactive tab chip darker than the active tab, ${group.name}`, () => {
         for (const inputs of group.cases) {
            for (const theme of THEMES) {
               const table = solveOnce(inputs, theme, group.tone).table
               expect(luminance(table.tabIdle), describeCase(inputs, theme, group.tone)).toBeLessThan(luminance(table.tabActive))
            }
         }
      })

      it(`list each role at most once among the adjustments, ${group.name}`, () => {
         for (const inputs of group.cases) {
            for (const theme of THEMES) {
               const roles = solveOnce(inputs, theme, group.tone).adjustments.map(adjustment => adjustment.role)
               expect(new Set(roles).size, describeCase(inputs, theme, group.tone)).toBe(roles.length)
            }
         }
      })
   }
})
