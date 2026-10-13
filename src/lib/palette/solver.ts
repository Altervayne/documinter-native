/*
 * The palette solver: from the inputs to a full role table for one theme, every text role SOLVED for contrast,
 * not just checked. Each neutral keeps the lightness the default table gives its role, takes the chosen tint
 * (an OKLCH chroma capped at a hint) and widens or narrows around the theme's anchor for the contrast step; then
 * every color that carries text or a signal moves in lightness only (hue and chroma kept) until it reaches its
 * goal on every surface it sits on. Before the text, the four surface steps (front, light grey, grey, canvas) are
 * moved apart until each stands its floor off the next, a group of roles at a time and only away from its back. When a goal cannot be reached anywhere, the color takes the lightness that
 * comes closest, and the checks at the end say honestly which minimum, if any, is still unmet.
 */

// -- Lib Imports --
import { contrast, hexToOklch, luminance, oklchToHex } from './color'
import { isDefaultPalette, type PaletteInputs } from './inputs'
import { defaultTable, type PaletteTheme, type Role, type RoleTable } from './roles'

// #########
// # TYPES #
// #########

export type StepCheckId = 'stepFrontSide' | 'stepSideContents' | 'stepContentsCanvas' | 'stepFieldContents' | 'stepHover'

export type CheckId =
   | 'text' | 'muted' | 'faint' | 'accentText' | 'accentRing' | 'onAccent'
   | 'bandText' | 'bandMuted' | 'tabActiveText' | 'tabIdleText' | 'tabDistinction' | 'unsavedDot' | 'neverSavedDot'
   | 'data' | 'template' | 'onTemplate' | 'red' | 'yellow' | 'green'
   | StepCheckId

export type StepName = 'front' | 'lightGrey' | 'grey' | 'canvas'

interface CheckRule {
   id:         CheckId
   foreground: Role
   on:         readonly Role[]
   /** WCAG 2: 4.5 for text, 3 for a non-text mark; 1.2 is the floor kept between two tab fills. */
   minimum:    number
}

/**
 * Two fills, not a text pair: every role of `fronts` must stand at least `minimum` off every role of `backs` AND
 * be lighter, so a palette that inverts a step fails even at a high ratio.
 */
interface StepRule {
   id:      StepCheckId
   fronts:  readonly Role[]
   backs:   readonly Role[]
   minimum: number
}

export interface PaletteCheck extends CheckRule {
   /** The lowest ratio across `on`. */
   ratio:    number
   lowestOn: Role
   pass:     boolean
}

/** A color the solver moved, and how far it got. */
export interface PaletteAdjustment {
   role:  Role
   theme: PaletteTheme
   from:  string
   to:    string
   /** The lowest ratio it now reaches on its surfaces. */
   ratio: number
}

export interface SolvedPalette {
   theme:       PaletteTheme
   table:       RoleTable
   adjustments: PaletteAdjustment[]
   checks:      PaletteCheck[]
   /** The checks still below their minimum: empty when every text passes. */
   unmet:       PaletteCheck[]
}

interface Constraint {
   on:      readonly string[]
   goal:    number
   minimum: number
}

// #############
// # CONSTANTS #
// #############

/** The most chroma the neutral tint reaches at full strength: a hint of hue, never a color. */
export const TINT_CHROMA_CAP = 0.012

const LIGHTNESS_STEP = 0.004

const NEW_SURFACES: readonly Role[] = ['dialog', 'dialogSide', 'strip', 'footer', 'window', 'sheet']
const TEXT_SURFACES: readonly Role[] = ['frame', 'canvas', 'start', 'panel', 'panelHead', 'raised', 'control', 'hover', ...NEW_SURFACES]
// Not the canvas, not the hover: faint never sits on either.
const FAINT_SURFACES: readonly Role[] = ['frame', 'panel', 'panelHead', 'raised', 'control', ...NEW_SURFACES]
const ACCENT_TEXT_SURFACES: readonly Role[] = ['frame', 'canvas', 'panel', 'panelHead', 'raised', 'control', 'hover', ...NEW_SURFACES]
// The panel header bars carry the changed dot (accent fill), warning marks, data and template text.
const RING_SURFACES: readonly Role[] = ['canvas', 'panel', 'panelHead', 'raised', 'window', 'dialog', 'dialogSide']
const SEMANTIC_SURFACES: readonly Role[] = ['panel', 'panelHead', 'window', 'dialog', 'dialogSide', 'raised']
const BAND_SURFACES: readonly Role[] = ['band', 'bandHover']
const TAB_IDLE_SURFACES: readonly Role[] = ['tabIdle', 'tabIdleHover']

/** Every pair the app paints, with its minimum. The solver's result is judged by these alone. */
export const CHECK_RULES: readonly CheckRule[] = [
   { id: 'text',           foreground: 'text',        on: TEXT_SURFACES,                minimum: 4.5 },
   { id: 'muted',          foreground: 'muted',       on: TEXT_SURFACES,                minimum: 4.5 },
   { id: 'faint',          foreground: 'faint',       on: FAINT_SURFACES,               minimum: 3 },
   { id: 'accentText',     foreground: 'accentText',  on: ACCENT_TEXT_SURFACES,         minimum: 4.5 },
   { id: 'accentRing',     foreground: 'accentFill',  on: RING_SURFACES,                minimum: 3 },
   { id: 'onAccent',       foreground: 'onAccent',    on: ['accentFill'],               minimum: 4.5 },
   { id: 'bandText',       foreground: 'bandText',    on: BAND_SURFACES,                minimum: 4.5 },
   { id: 'bandMuted',      foreground: 'bandMuted',   on: BAND_SURFACES,                minimum: 4.5 },
   { id: 'tabActiveText',  foreground: 'text',        on: ['tabActive'],                minimum: 4.5 },
   { id: 'tabIdleText',    foreground: 'tabIdleText', on: TAB_IDLE_SURFACES,            minimum: 4.5 },
   { id: 'tabDistinction', foreground: 'tabIdle',     on: ['tabActive'],                minimum: 1.2 },
   { id: 'unsavedDot',     foreground: 'yellow',      on: ['tabIdle'],                  minimum: 3 },
   { id: 'neverSavedDot',  foreground: 'red',         on: ['tabIdle'],                  minimum: 3 },
   { id: 'data',           foreground: 'data',        on: SEMANTIC_SURFACES,              minimum: 4.5 },
   { id: 'template',       foreground: 'template',    on: SEMANTIC_SURFACES,              minimum: 4.5 },
   { id: 'onTemplate',     foreground: 'onTemplate',  on: ['template'],                   minimum: 4.5 },
   { id: 'red',            foreground: 'red',         on: SEMANTIC_SURFACES,              minimum: 4.5 },
   { id: 'yellow',         foreground: 'yellow',      on: ['frame', ...SEMANTIC_SURFACES], minimum: 4.5 },
   { id: 'green',          foreground: 'green',       on: ['frame', 'panel', 'dialog'],   minimum: 4.5 },
]

/**
 * The surface steps, lightest first, the same order in both themes. Every role of a group carries one value in the
 * default tables and moves as one. Dark keeps `control` out of the front (a field a shade lighter than a card) and
 * puts the content sheet on the panel grey; light makes the sheet and every field white.
 */
export const STEP_GROUPS: Record<PaletteTheme, Record<StepName, readonly Role[]>> = {
   light: {
      front:     ['frame', 'panelHead', 'tabActive', 'strip', 'footer', 'raised', 'control', 'sheet'],
      lightGrey: ['dialog', 'dialogSide', 'start'],
      grey:      ['panel', 'window'],
      canvas:    ['canvas'],
   },
   dark: {
      front:     ['frame', 'panelHead', 'tabActive', 'strip', 'footer', 'raised'],
      lightGrey: ['dialog', 'dialogSide'],
      grey:      ['panel', 'window', 'sheet'],
      canvas:    ['canvas', 'start'],
   },
}

interface StepFloors {
   frontOffSide:      number
   sideOffContents:   number
   contentsOffCanvas: number
   fieldOffContents:  number
   hover:             number
}

/**
 * How far each step stands off the next. No WCAG minimum applies between two fills: light asks 1.06 per step
 * (Windows 11 lays its cards about 1.05 off their page) and 1.12 for a field or a card on the grey; dark steps read
 * larger at the same ratio, so 1.04 from the front to the contents, 1.06 for the contents off the canvas.
 */
export const STEP_FLOORS: Record<PaletteTheme, StepFloors> = {
   light: { frontOffSide: 1.06, sideOffContents: 1.06, contentsOffCanvas: 1.06, fieldOffContents: 1.12, hover: 1.06 },
   dark:  { frontOffSide: 1.04, sideOffContents: 1.04, contentsOffCanvas: 1.06, fieldOffContents: 1.1, hover: 1.06 },
}

/** The step checks of a theme. The hover sits under the grey in light and over the front in dark. */
function stepRules(theme: PaletteTheme): StepRule[] {
   const groups = STEP_GROUPS[theme]
   const floors = STEP_FLOORS[theme]
   const fronts: readonly Role[] = groups.front.includes('control') ? groups.front : [...groups.front, 'control']
   return [
      { id: 'stepFrontSide',      fronts,                        backs: groups.lightGrey, minimum: floors.frontOffSide },
      { id: 'stepSideContents',   fronts: groups.lightGrey,      backs: groups.grey,      minimum: floors.sideOffContents },
      { id: 'stepContentsCanvas', fronts: groups.grey,           backs: groups.canvas,    minimum: floors.contentsOffCanvas },
      { id: 'stepFieldContents',  fronts: ['control', 'raised'], backs: groups.grey,      minimum: floors.fieldOffContents },
      theme === 'light'
         ? { id: 'stepHover', fronts: groups.grey, backs: ['hover'],    minimum: floors.hover }
         : { id: 'stepHover', fronts: ['hover'],   backs: groups.front, minimum: floors.hover },
   ]
}

const NEUTRAL_ROLES: readonly Role[] = [
   'frame', 'canvas', 'start', 'panel', 'panelHead', ...NEW_SURFACES, 'raised', 'control', 'hover', 'border',
   'tabActive', 'tabIdle', 'tabIdleHover',
]
const MONO_NEUTRAL_ROLES: readonly Role[] = ['band', 'bandHover', 'bandBorder']

/** The semantic hues keep their hue but are re-checked on the tinted surfaces. */
const SEMANTIC_ROLES = ['green', 'yellow', 'red', 'data', 'template'] as const satisfies readonly Role[]

// The label on the accent fill: white in light, near black in dark.
const ON_ACCENT: Record<PaletteTheme, string> = { light: '#ffffff', dark: '#0a0f0d' }

// The band in color: the accent's hue at a fixed lightness per theme, its chroma capped so it never glares
// (calmer in dark).
const BAND_LIGHTNESS: Record<PaletteTheme, number> = { light: 0.46, dark: 0.36 }
const BAND_CHROMA_CAP: Record<PaletteTheme, number> = { light: 0.12, dark: 0.06 }
const BAND_HOVER_SHIFT: Record<PaletteTheme, number> = { light: -0.04, dark: 0.04 }

// ###########
// # HELPERS #
// ###########

function lowestRatio(hex: string, surfaces: readonly string[]): number {
   return Math.min(...surfaces.map(surface => contrast(hex, surface)))
}

function meetsGoals(hex: string, constraints: readonly Constraint[]): boolean {
   return constraints.every(constraint => lowestRatio(hex, constraint.on) >= constraint.goal)
}

/** How close a color comes to its goals: 1 or more when it meets every one. */
function goalScore(hex: string, constraints: readonly Constraint[]): number {
   return Math.min(...constraints.map(constraint => lowestRatio(hex, constraint.on) / constraint.goal))
}

/** Every lightness from `start` toward one end, the end itself included. */
function lightnessesToward(start: number, direction: 1 | -1): number[] {
   const values: number[] = []
   for (let index = 1; ; index++) {
      const lightness = start + direction * index * LIGHTNESS_STEP
      if (lightness <= 0 || lightness >= 1) {
         values.push(direction > 0 ? 1 : 0)
         return values
      }
      values.push(lightness)
   }
}

/**
 * Moves a color's lightness, hue and chroma kept, to the nearest value that meets every goal: first toward the
 * preferred side (darker in light, lighter in dark), then the other. When no lightness meets them, the one that
 * comes closest wins.
 */
function moveLightness(hex: string, constraints: readonly Constraint[], preferDarker: boolean): string {
   if (meetsGoals(hex, constraints)) return hex
   const start = hexToOklch(hex)
   const directions: Array<1 | -1> = preferDarker ? [-1, 1] : [1, -1]
   for (const direction of directions) {
      for (const lightness of lightnessesToward(start.l, direction)) {
         const candidate = oklchToHex(lightness, start.c, start.h)
         if (meetsGoals(candidate, constraints)) return candidate
      }
   }
   let best = hex
   let bestScore = goalScore(hex, constraints)
   for (const lightness of [0, ...lightnessesToward(0, 1)]) {
      const candidate = oklchToHex(lightness, start.c, start.h)
      const score = goalScore(candidate, constraints)
      if (score > bestScore) {
         best = candidate
         bestScore = score
      }
   }
   return best
}

/** True when `hex` stands `ratio` off every back, on the given side of each (darker or lighter). */
function standsOff(hex: string, backs: readonly string[], ratio: number, darker: boolean): boolean {
   const own = luminance(hex)
   return backs.every(back => (darker ? own <= luminance(back) : own >= luminance(back)) && contrast(hex, back) >= ratio)
}

/**
 * Moves a surface's lightness one way only, away from its backs, until it stands its floor off each. Unlike
 * `moveLightness` it never turns back, so a step it cannot reach stays honest (the check reports it) instead of
 * landing on the wrong side of its back.
 */
function moveStep(hex: string, requirements: ReadonlyArray<{ backs: readonly string[], ratio: number }>, darker: boolean): string {
   const meets = (candidate: string): boolean => requirements.every(({ backs, ratio }) => standsOff(candidate, backs, ratio, darker))
   if (meets(hex)) return hex
   const start = hexToOklch(hex)
   let candidate = hex
   for (const lightness of lightnessesToward(start.l, darker ? -1 : 1)) {
      candidate = oklchToHex(lightness, start.c, start.h)
      if (meets(candidate)) return candidate
   }
   return candidate
}

/** The neutral re-tinted: the role's lightness spread around the anchor, the chosen hue and chroma. */
function retint(hex: string, hue: number, chroma: number, spread: number, anchor: number): string {
   const lightness = Math.max(0, Math.min(1, anchor + (hexToOklch(hex).l - anchor) * spread))
   return oklchToHex(lightness, chroma, hue)
}

// ##########
// # CHECKS #
// ##########

function checkStep(table: RoleTable, rule: StepRule): PaletteCheck {
   let ratio = Infinity
   let lowestOn = rule.backs[0]
   let ordered = true
   for (const front of rule.fronts) {
      for (const back of rule.backs) {
         const pairRatio = contrast(table[front], table[back])
         if (luminance(table[front]) < luminance(table[back])) ordered = false
         if (pairRatio < ratio) {
            ratio = pairRatio
            lowestOn = back
         }
      }
   }
   // Labelled by its first front role, so the summary names it a surface.
   return {
      id: rule.id, foreground: rule.fronts[0], on: rule.backs, minimum: rule.minimum,
      ratio, lowestOn, pass: ordered && ratio >= rule.minimum,
   }
}

/** Every pair of a table against its minimum, then every surface step against the theme's floor. */
export function checkPalette(table: RoleTable, theme: PaletteTheme): PaletteCheck[] {
   const pairs = CHECK_RULES.map(rule => {
      let ratio = Infinity
      let lowestOn = rule.on[0]
      for (const surface of rule.on) {
         const pairRatio = contrast(table[rule.foreground], table[surface])
         if (pairRatio < ratio) {
            ratio = pairRatio
            lowestOn = surface
         }
      }
      return { ...rule, ratio, lowestOn, pass: ratio >= rule.minimum }
   })
   return [...pairs, ...stepRules(theme).map(rule => checkStep(table, rule))]
}

function finish(theme: PaletteTheme, table: RoleTable, adjustments: PaletteAdjustment[]): SolvedPalette {
   const checks = checkPalette(table, theme)
   return { theme, table, adjustments, checks, unmet: checks.filter(check => !check.pass) }
}

// ##########
// # SOLVER #
// ##########

/** The full role table of one theme for these inputs, what the solver moved, and what it could not solve. */
export function solvePalette(inputs: PaletteInputs, theme: PaletteTheme): SolvedPalette {
   const ladder = defaultTable(theme, inputs.mono)
   // The default inputs give the hand-checked tables themselves.
   if (isDefaultPalette(inputs)) return finish(theme, ladder, [])

   const table: RoleTable = { ...ladder }
   const adjustments: PaletteAdjustment[] = []
   const preferDarker = theme === 'light'
   const chroma = Math.max(0, Math.min(100, inputs.tintStrength)) / 100 * TINT_CHROMA_CAP
   const isHigh = inputs.contrast > 0
   const surfaceAnchor = theme === 'dark' ? 0.18 : 0.95
   const textAnchor = theme === 'dark' ? 0.9 : 0.25

   const surfacesOf = (roles: readonly Role[]): string[] => roles.map(role => table[role])

   // A role moved twice is listed once: where it started, where it ended.
   function record(role: Role, from: string, to: string, ratio: number): void {
      const earlier = adjustments.find(adjustment => adjustment.role === role)
      if (earlier === undefined) adjustments.push({ role, theme, from, to, ratio })
      else Object.assign(earlier, { to, ratio })
   }

   function solve(role: Role, start: string, constraints: readonly Constraint[], darker = preferDarker): void {
      const solved = moveLightness(start, constraints, darker)
      if (solved !== start) record(role, start, solved, Math.min(...constraints.map(constraint => lowestRatio(solved, constraint.on))))
      table[role] = solved
   }

   // A step group (or a single role) moves as one and is listed under its first role.
   function solveStep(roles: readonly Role[], requirements: ReadonlyArray<{ backs: readonly Role[], ratio: number }>, darker: boolean): void {
      const start = table[roles[0]]
      const resolved = requirements.map(({ backs, ratio }) => ({ backs: surfacesOf(backs), ratio }))
      const solved = moveStep(start, resolved, darker)
      if (solved === start) return
      record(roles[0], start, solved, Math.min(...resolved.map(({ backs }) => lowestRatio(solved, backs))))
      for (const role of roles) table[role] = solved
   }

   // ==== Neutrals: the default lightness per role, the chosen tint, the contrast spread ====
   const groups = STEP_GROUPS[theme]
   const neutralRoles = inputs.mono ? [...NEUTRAL_ROLES, ...MONO_NEUTRAL_ROLES] : NEUTRAL_ROLES
   for (const role of neutralRoles) {
      // In light the white front keeps its ceiling under every contrast step (Soft would pull it to about #fcfcfc
      // and every step behind it darker).
      const spread = theme === 'light' && groups.front.includes(role) ? 1 : 1 + 0.18 * inputs.contrast
      table[role] = retint(ladder[role], inputs.tintHue, chroma, spread, surfaceAnchor)
   }
   for (const role of ['text', 'muted', 'faint'] as const) {
      table[role] = retint(ladder[role], inputs.tintHue, chroma / 2, 1 + 0.12 * inputs.contrast, textAnchor)
   }

   // ==== Steps: each surface stands its floor off the next, moved away from its back only ====
   const floors = STEP_FLOORS[theme]
   if (theme === 'light') {
      // The white front holds; every step behind it moves darker.
      solveStep(groups.lightGrey, [{ backs: groups.front, ratio: floors.frontOffSide }], true)
      solveStep(groups.grey, [
         { backs: groups.lightGrey, ratio: floors.sideOffContents },
         { backs: ['control', 'raised'], ratio: floors.fieldOffContents },
      ], true)
      solveStep(groups.canvas, [{ backs: groups.grey, ratio: floors.contentsOffCanvas }], true)
      solveStep(['hover'], [{ backs: groups.grey, ratio: floors.hover }], true)
   } else {
      // The grey contents hold; the canvas moves darker, every step in front of them lighter.
      solveStep(groups.canvas, [{ backs: groups.grey, ratio: floors.contentsOffCanvas }], true)
      solveStep(groups.lightGrey, [{ backs: groups.grey, ratio: floors.sideOffContents }], false)
      solveStep(groups.front, [
         { backs: groups.lightGrey, ratio: floors.frontOffSide },
         { backs: groups.grey, ratio: floors.fieldOffContents },
      ], false)
      solveStep(['control'], [
         { backs: groups.grey, ratio: floors.fieldOffContents },
         { backs: groups.lightGrey, ratio: floors.frontOffSide },
      ], false)
      solveStep(['hover'], [{ backs: groups.front, ratio: floors.hover }], false)
   }

   // ==== Text: a comfortable goal per contrast step, never under AA ====
   solve('text', table.text, [{ on: surfacesOf(TEXT_SURFACES), goal: isHigh ? 14 : 10, minimum: 4.5 }])
   solve('muted', table.muted, [{ on: surfacesOf(TEXT_SURFACES), goal: isHigh ? 7 : 4.6, minimum: 4.5 }])
   solve('faint', table.faint, [{ on: surfacesOf(FAINT_SURFACES), goal: 3, minimum: 3 }])

   // ==== Accent: the fill under its label and as a ring; the text tone on every surface ====
   const accentInput = theme === 'dark' && inputs.darkAccent !== null ? inputs.darkAccent : inputs.accent
   table.onAccent = ON_ACCENT[theme]
   solve('accentFill', accentInput, [
      { on: [table.onAccent], goal: 4.6, minimum: 4.5 },
      { on: surfacesOf(RING_SURFACES), goal: 3, minimum: 3 },
   ])
   solve('accentText', accentInput, [{ on: surfacesOf(ACCENT_TEXT_SURFACES), goal: 4.6, minimum: 4.5 }])

   // ==== Tabs: the inactive chip kept apart from the active tab, its label readable on it ====
   // Away from the active tab on the chip's own side (darker in both themes today).
   const idleIsDarker = luminance(ladder.tabIdle) < luminance(ladder.tabActive)
   solve('tabIdle', table.tabIdle, [{ on: [table.tabActive], goal: 1.22, minimum: 1.2 }], idleIsDarker)
   const idleText = retint(ladder.tabIdleText, inputs.tintHue, chroma / 2, 1, textAnchor)
   solve('tabIdleText', idleText, [{ on: surfacesOf(TAB_IDLE_SURFACES), goal: 4.6, minimum: 4.5 }])

   // ==== The band: the accent's deep shade, or Mono's tinted neutral ====
   if (inputs.mono) {
      solve('bandText', ladder.bandText, [{ on: surfacesOf(BAND_SURFACES), goal: 10, minimum: 4.5 }], false)
      const bandMuted = retint(ladder.bandMuted, inputs.tintHue, chroma, 1, 0.9)
      solve('bandMuted', bandMuted, [{ on: surfacesOf(BAND_SURFACES), goal: 4.6, minimum: 4.5 }], false)
   } else {
      const accent = hexToOklch(accentInput)
      const bandChroma = Math.min(accent.c, BAND_CHROMA_CAP[theme])
      table.band = oklchToHex(BAND_LIGHTNESS[theme], bandChroma, accent.h)
      table.bandHover = oklchToHex(BAND_LIGHTNESS[theme] + BAND_HOVER_SHIFT[theme], bandChroma, accent.h)
      table.bandBorder = oklchToHex(BAND_LIGHTNESS[theme] + 0.08, Math.min(accent.c, 0.06), accent.h)
      const bandText = theme === 'dark' ? oklchToHex(0.96, 0.015, accent.h) : '#ffffff'
      solve('bandText', bandText, [{ on: surfacesOf(BAND_SURFACES), goal: 4.6, minimum: 4.5 }], false)
      solve('bandMuted', oklchToHex(0.9, 0.03, accent.h), [{ on: surfacesOf(BAND_SURFACES), goal: 4.6, minimum: 4.5 }], false)
   }

   // ==== Semantic hues: kept, only their lightness moves if a tinted surface took them under ====
   // As text they aim a little over AA, like every other text role; as a dot on the tab chip they keep their 3.
   for (const role of SEMANTIC_ROLES) {
      const constraints = CHECK_RULES
         .filter(rule => rule.foreground === role)
         .map(rule => ({ on: surfacesOf(rule.on), goal: rule.minimum >= 4.5 ? 4.6 : rule.minimum, minimum: rule.minimum }))
      solve(role, table[role], constraints)
   }

   return finish(theme, table, adjustments)
}
