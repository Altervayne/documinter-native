/*
 * The palette solver: from the inputs to a full role table for one theme and surface tone, every text role SOLVED
 * for contrast, not just checked. Each neutral keeps the lightness the default table gives its role, takes the
 * chosen tint (an OKLCH chroma capped at a hint) and widens or narrows around the theme's anchor for the contrast
 * step; under Accent tint the roles the tone changes also lean to the accent's hue. Then every color that carries
 * text or a signal moves in lightness only (hue and chroma kept) until it reaches its goal on every surface it sits
 * on. Before the text, the surface steps are moved apart until each stands its floor off the next, a group of roles
 * at a time and only away from its back. When a goal cannot be reached anywhere, the color takes the lightness that
 * comes closest, and the checks at the end say honestly which minimum, if any, is still unmet.
 */

// -- Lib Imports --
import { contrast, hexToOklch, luminance, mixHex, oklchToHex } from './color'
import { DEFAULT_ACCENT, isDefaultPalette, type PaletteInputs } from './inputs'
import { TONE_ROLES, defaultTable, type PaletteTheme, type Role, type RoleTable } from './roles'

// -- Type Imports --
import type { SurfaceTone } from '../appSettings'

// #########
// # TYPES #
// #########

export type StepCheckId =
   | 'stepBarSurface' | 'stepFieldSurface' | 'stepHoverField' | 'stepCanvasSurface'
   | 'stepFrontSide' | 'stepSideContents' | 'stepContentsCanvas' | 'stepFieldContents' | 'stepHover'

export type CheckId =
   | 'text' | 'muted' | 'mutedSelected' | 'mutedSelectedHover' | 'faint' | 'accentText' | 'accentRing' | 'onAccent'
   | 'bandText' | 'bandMuted' | 'tabActiveText' | 'tabIdleText' | 'tabDistinction' | 'unsavedDot' | 'neverSavedDot'
   | 'data' | 'template' | 'onTemplate' | 'red' | 'yellow' | 'green'
   | StepCheckId

export type LightStepName = 'surface' | 'bar' | 'field' | 'canvas'

export type DarkStepName = 'front' | 'lightGrey' | 'grey' | 'canvas'

export type StepName = LightStepName | DarkStepName

interface CheckRule {
   id:         CheckId
   foreground: Role
   on:         readonly Role[]
   /** The color sits on a selected row over each `on` surface, not on the surface itself: the selected tint, or
    *  the hovered selected row (opaque, so the same on every surface). */
   tint?:      'selected' | 'selectedHover'
   /** WCAG 2: 4.5 for text, 3 for a non-text mark; 1.2 is the floor kept between two tab fills. */
   minimum:    number
}

/**
 * Two fills, not a text pair: every role of `fronts` must stand at least `minimum` off every role of `backs` AND
 * be lighter, so a palette that inverts a step fails even at a high ratio. In light the white surfaces are the
 * fronts: every step sits darker behind them.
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
   tone:        SurfaceTone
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
// A selected row in a panel or window list, or in a dialog's side list.
const SELECTED_SURFACES: readonly Role[] = ['panel', 'window', 'dialogSide']

/** The accent's share in `--color-selected` (src/index.css), over the row's surface. */
export const SELECTED_SHARE: Record<PaletteTheme, number> = { light: 0.12, dark: 0.18 }

/** `--color-selected-hover` (src/index.css): the accent's share over one fixed role per theme. */
export const SELECTED_HOVER: Record<PaletteTheme, { share: number, over: Role }> = {
   light: { share: 0.24, over: 'panel' },
   dark:  { share: 0.26, over: 'canvas' },
}

/** Every pair the app paints, with its minimum. The solver's result is judged by these alone. */
export const CHECK_RULES: readonly CheckRule[] = [
   { id: 'text',           foreground: 'text',        on: TEXT_SURFACES,                minimum: 4.5 },
   { id: 'muted',          foreground: 'muted',       on: TEXT_SURFACES,                minimum: 4.5 },
   { id: 'mutedSelected',  foreground: 'muted',       on: SELECTED_SURFACES, tint: 'selected', minimum: 4.5 },
   { id: 'mutedSelectedHover', foreground: 'muted',   on: SELECTED_SURFACES, tint: 'selectedHover', minimum: 4.5 },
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
 * The surface steps of each theme. Every role of a group carries one value in the Neutral tables and moves as one
 * (Accent tint leans part of a dark group, which then carries two values that move together). Light steps down
 * from white surfaces: the bars on them, the fields, the canvas. Dark steps up from the grey contents: the dialog
 * grey, then the front; its fields stay out of the front (a field a shade lighter than a card).
 */
export const STEP_GROUPS: { light: Record<LightStepName, readonly Role[]>, dark: Record<DarkStepName, readonly Role[]> } = {
   light: {
      surface: ['frame', 'panel', 'window', 'dialog', 'sheet', 'raised', 'tabActive'],
      bar:     ['panelHead', 'strip', 'footer', 'dialogSide'],
      field:   ['control'],
      canvas:  ['canvas'],
   },
   dark: {
      front:     ['frame', 'panelHead', 'tabActive', 'strip', 'footer', 'raised'],
      lightGrey: ['dialog', 'dialogSide'],
      grey:      ['panel', 'window', 'sheet'],
      canvas:    ['canvas', 'start'],
   },
}

interface LightStepFloors {
   barOffSurface:    number
   fieldOffSurface:  number
   hoverOffField:    number
   canvasOffSurface: number
}

interface DarkStepFloors {
   frontOffSide:      number
   sideOffContents:   number
   contentsOffCanvas: number
   fieldOffContents:  number
   hover:             number
}

/**
 * How far each step stands off the next. No WCAG minimum applies between two fills: light asks 1.06 for a bar, the
 * canvas and the hover off a field (Windows 11 lays its cards about 1.05 off their page) and 1.12 for a field on a
 * surface; dark steps read larger at the same ratio, so 1.04 from the front to the contents, 1.06 for the contents
 * off the canvas.
 */
export const STEP_FLOORS: { light: LightStepFloors, dark: DarkStepFloors } = {
   light: { barOffSurface: 1.06, fieldOffSurface: 1.12, hoverOffField: 1.06, canvasOffSurface: 1.06 },
   dark:  { frontOffSide: 1.04, sideOffContents: 1.04, contentsOffCanvas: 1.06, fieldOffContents: 1.1, hover: 1.06 },
}

/** The step checks of a theme. The hover sits under the field in light and over the front in dark. */
function stepRules(theme: PaletteTheme): StepRule[] {
   if (theme === 'light') {
      const groups = STEP_GROUPS.light
      const floors = STEP_FLOORS.light
      return [
         { id: 'stepBarSurface',    fronts: groups.surface, backs: groups.bar,    minimum: floors.barOffSurface },
         { id: 'stepFieldSurface',  fronts: groups.surface, backs: groups.field,  minimum: floors.fieldOffSurface },
         { id: 'stepHoverField',    fronts: groups.field,   backs: ['hover'],     minimum: floors.hoverOffField },
         { id: 'stepCanvasSurface', fronts: groups.surface, backs: groups.canvas, minimum: floors.canvasOffSurface },
      ]
   }
   const groups = STEP_GROUPS.dark
   const floors = STEP_FLOORS.dark
   return [
      { id: 'stepFrontSide',      fronts: [...groups.front, 'control'], backs: groups.lightGrey, minimum: floors.frontOffSide },
      { id: 'stepSideContents',   fronts: groups.lightGrey,             backs: groups.grey,      minimum: floors.sideOffContents },
      { id: 'stepContentsCanvas', fronts: groups.grey,                  backs: groups.canvas,    minimum: floors.contentsOffCanvas },
      { id: 'stepFieldContents',  fronts: ['control', 'raised'],        backs: groups.grey,      minimum: floors.fieldOffContents },
      { id: 'stepHover',          fronts: ['hover'],                    backs: groups.front,     minimum: floors.hover },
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

/** The selected tint over a surface, as `--color-selected` paints it. */
function selectedOver(table: RoleTable, surface: Role, theme: PaletteTheme): string {
   return mixHex(table[surface], table.accentFill, SELECTED_SHARE[theme])
}

/** A hovered selected row, as `--color-selected-hover` paints it. */
function selectedHover(table: RoleTable, theme: PaletteTheme): string {
   return mixHex(table[SELECTED_HOVER[theme].over], table.accentFill, SELECTED_HOVER[theme].share)
}

/** True when `hex` stands `ratio` off every back, on the given side of each (darker or lighter). */
function standsOff(hex: string, backs: readonly string[], ratio: number, darker: boolean): boolean {
   const own = luminance(hex)
   return backs.every(back => (darker ? own <= luminance(back) : own >= luminance(back)) && contrast(hex, back) >= ratio)
}

/**
 * Moves a step's colors one way only, away from their backs, by one shared lightness offset (each keeps its hue and
 * chroma), until every one stands its floor off each back. Unlike `moveLightness` it never turns back, so a step it
 * cannot reach stays honest (the check reports it) instead of landing on the wrong side of its back.
 */
function moveStep(hexes: readonly string[], requirements: ReadonlyArray<{ backs: readonly string[], ratio: number }>, darker: boolean): string[] {
   const meets = (candidates: readonly string[]): boolean => candidates.every(candidate =>
      requirements.every(({ backs, ratio }) => standsOff(candidate, backs, ratio, darker)))
   if (meets(hexes)) return [...hexes]
   const starts = hexes.map(hexToOklch)
   let candidates = [...hexes]
   for (const lightness of lightnessesToward(starts[0].l, darker ? -1 : 1)) {
      const offset = lightness - starts[0].l
      candidates = starts.map(start => oklchToHex(start.l + offset, start.c, start.h))
      if (meets(candidates)) return candidates
   }
   return candidates
}

/** The neutral re-tinted: the role's lightness spread around the anchor, the chosen hue and chroma. */
function retint(hex: string, hue: number, chroma: number, spread: number, anchor: number): string {
   const lightness = Math.max(0, Math.min(1, anchor + (hexToOklch(hex).l - anchor) * spread))
   return oklchToHex(lightness, chroma, hue)
}

interface Lean {
   /** 0 gives the Neutral value, 1 the lightness and chroma of the default Accent tint value. */
   share:      number
   accentHue:  number
   tintHue:    number
   tintChroma: number
}

/**
 * A role Accent tint changes, re-tinted: its lightness taken between the Neutral and the Accent tint value by the
 * share, its lean (the Accent tint value's chroma times the share) turned to the accent's hue and added to the
 * neutral tint, then spread around the anchor like `retint`.
 */
function leanToAccent(neutral: string, leaned: string, lean: Lean, spread: number, anchor: number): string {
   const from = hexToOklch(neutral)
   const to = hexToOklch(leaned)
   const base = from.l + (to.l - from.l) * lean.share
   const lightness = Math.max(0, Math.min(1, anchor + (base - anchor) * spread))
   const leanChroma = to.c * lean.share
   const toRadians = Math.PI / 180
   const greenRed = lean.tintChroma * Math.cos(lean.tintHue * toRadians) + leanChroma * Math.cos(lean.accentHue * toRadians)
   const blueYellow = lean.tintChroma * Math.sin(lean.tintHue * toRadians) + leanChroma * Math.sin(lean.accentHue * toRadians)
   const hue = (Math.atan2(blueYellow, greenRed) / toRadians + 360) % 360
   return oklchToHex(lightness, Math.hypot(greenRed, blueYellow), hue)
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
         const back = rule.tint === 'selected' ? selectedOver(table, surface, theme)
            : rule.tint === 'selectedHover' ? selectedHover(table, theme)
            : table[surface]
         const pairRatio = contrast(table[rule.foreground], back)
         if (pairRatio < ratio) {
            ratio = pairRatio
            lowestOn = surface
         }
      }
      return { ...rule, ratio, lowestOn, pass: ratio >= rule.minimum }
   })
   return [...pairs, ...stepRules(theme).map(rule => checkStep(table, rule))]
}

function finish(theme: PaletteTheme, tone: SurfaceTone, table: RoleTable, adjustments: PaletteAdjustment[]): SolvedPalette {
   const checks = checkPalette(table, theme)
   return { theme, tone, table, adjustments, checks, unmet: checks.filter(check => !check.pass) }
}

// ##########
// # SOLVER #
// ##########

/** The full role table of one theme for these inputs (their `accentTint` picks the surface tone), what the solver
 *  moved, and what it could not solve. */
export function solvePalette(inputs: PaletteInputs, theme: PaletteTheme): SolvedPalette {
   const tone: SurfaceTone = inputs.accentTint ? 'accent' : 'neutral'
   const ladder = defaultTable(theme, tone, inputs.mono)
   // The Mint colors give the hand-checked tables themselves, in either tone.
   if (isDefaultPalette({ ...inputs, accentTint: false })) return finish(theme, tone, ladder, [])

   const table: RoleTable = { ...ladder }
   const adjustments: PaletteAdjustment[] = []
   const preferDarker = theme === 'light'
   const chroma = Math.max(0, Math.min(100, inputs.tintStrength)) / 100 * TINT_CHROMA_CAP
   const isHigh = inputs.contrast > 0
   const surfaceAnchor = theme === 'dark' ? 0.18 : 0.95
   const textAnchor = theme === 'dark' ? 0.9 : 0.25

   const accentInput = theme === 'dark' && inputs.darkAccent !== null ? inputs.darkAccent : inputs.accent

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
      const starts = surfacesOf(roles)
      const resolved = requirements.map(({ backs, ratio }) => ({ backs: surfacesOf(backs), ratio }))
      const solved = moveStep(starts, resolved, darker)
      if (solved.every((hex, index) => hex === starts[index])) return
      record(roles[0], starts[0], solved[0], Math.min(...resolved.map(({ backs }) => lowestRatio(solved[0], backs))))
      roles.forEach((role, index) => { table[role] = solved[index] })
   }

   // ==== Neutrals: the default lightness per role, the chosen tint, the contrast spread ====
   // Under Accent tint the tone's roles lean to the accent as far as its chroma goes against Mint's: a gray or black
   // accent leans nothing and gives Neutral gray.
   const neutralLadder = defaultTable(theme, 'neutral', inputs.mono)
   const leanedRoles = tone === 'accent' ? TONE_ROLES[theme] : []
   const accentColor = hexToOklch(accentInput)
   const lean: Lean = {
      share: Math.min(1, accentColor.c / hexToOklch(DEFAULT_ACCENT).c),
      accentHue: accentColor.h, tintHue: inputs.tintHue, tintChroma: chroma,
   }
   const neutralRoles = inputs.mono ? [...NEUTRAL_ROLES, ...MONO_NEUTRAL_ROLES] : NEUTRAL_ROLES
   for (const role of neutralRoles) {
      // In light the white surfaces keep their ceiling under every contrast step (Soft would pull them to about
      // #fcfcfc and every step behind them darker).
      const spread = theme === 'light' && STEP_GROUPS.light.surface.includes(role) ? 1 : 1 + 0.18 * inputs.contrast
      table[role] = leanedRoles.includes(role)
         ? leanToAccent(neutralLadder[role], ladder[role], lean, spread, surfaceAnchor)
         : retint(ladder[role], inputs.tintHue, chroma, spread, surfaceAnchor)
   }
   for (const role of ['text', 'muted', 'faint'] as const) {
      table[role] = retint(ladder[role], inputs.tintHue, chroma / 2, 1 + 0.12 * inputs.contrast, textAnchor)
   }

   // ==== Steps: each surface stands its floor off the next, moved away from its back only ====
   if (theme === 'light') {
      const groups = STEP_GROUPS.light
      const floors = STEP_FLOORS.light
      // The white surfaces hold; every step behind them moves darker.
      solveStep(groups.bar, [{ backs: groups.surface, ratio: floors.barOffSurface }], true)
      solveStep(groups.field, [{ backs: groups.surface, ratio: floors.fieldOffSurface }], true)
      solveStep(['hover'], [{ backs: groups.field, ratio: floors.hoverOffField }], true)
      solveStep(groups.canvas, [{ backs: groups.surface, ratio: floors.canvasOffSurface }], true)
   } else {
      const groups = STEP_GROUPS.dark
      const floors = STEP_FLOORS.dark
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
   solve('faint', table.faint, [{ on: surfacesOf(FAINT_SURFACES), goal: 3, minimum: 3 }])

   // ==== Accent: the fill under its label and as a ring; the text tone on every surface ====
   table.onAccent = ON_ACCENT[theme]
   solve('accentFill', accentInput, [
      { on: [table.onAccent], goal: 4.6, minimum: 4.5 },
      { on: surfacesOf(RING_SURFACES), goal: 3, minimum: 3 },
   ])
   solve('accentText', accentInput, [{ on: surfacesOf(ACCENT_TEXT_SURFACES), goal: 4.6, minimum: 4.5 }])

   // ==== Muted: on every surface, and on a selected row and its hover, which the accent fill tints ====
   solve('muted', table.muted, [
      { on: surfacesOf(TEXT_SURFACES), goal: isHigh ? 7 : 4.6, minimum: 4.5 },
      { on: [...SELECTED_SURFACES.map(role => selectedOver(table, role, theme)), selectedHover(table, theme)], goal: 4.6, minimum: 4.5 },
   ])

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

   return finish(theme, tone, table, adjustments)
}
