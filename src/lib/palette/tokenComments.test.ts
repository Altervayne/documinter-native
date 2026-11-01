import { describe, expect, it } from 'vitest'

import { DEFAULT_TABLES, roleVariable, type PaletteTheme, type Role } from './roles'
import { checkPalette, type CheckId } from './solver'

// -- Type Imports --
import type { SurfaceTone } from '../appSettings'

// The contrast a role's comment in index.css promises is the lowest ratio the checks find for it in either tone,
// rounded down to one decimal, so the comment never claims more than the palette holds.

// The test runner hands a stylesheet back empty, so index.css is read from disk, from the project root.
const FILE_SYSTEM = 'node:fs'
const { readFileSync } = await import(/* @vite-ignore */ FILE_SYSTEM) as { readFileSync: (path: string, encoding: 'utf8') => string }
const PROJECT_ROOT = (globalThis as unknown as { process: { cwd: () => string } }).process.cwd()
const INDEX_CSS = readFileSync(`${PROJECT_ROOT}/src/index.css`, 'utf8')

const TONES: readonly SurfaceTone[] = ['neutral', 'accent']

const RULES: Record<PaletteTheme, string> = { dark: '@theme static', light: 'html[data-theme="light"]' }

/** Each commented role, and the checks its ratios stand for, in the order the comment gives them. */
const COMMENTED: ReadonlyArray<{ role: Role, checks: readonly CheckId[] }> = [
   { role: 'text',       checks: ['text'] },
   { role: 'muted',      checks: ['muted', 'mutedSelected', 'mutedSelectedHover'] },
   { role: 'faint',      checks: ['faint'] },
   { role: 'accentFill', checks: ['accentRing'] },
   { role: 'accentText', checks: ['accentText'] },
   { role: 'onAccent',   checks: ['onAccent'] },
]

/** The body of the first rule with exactly this selector, comments kept. */
function ruleBody(selector: string): string {
   const bare = INDEX_CSS.replace(/\/\*[\s\S]*?\*\//g, comment => comment.replace(/[{}]/g, ' '))
   const match = Array.from(bare.matchAll(/([^{}]+)\{([^{}]*)\}/g)).find(rule => rule[1].replace(/\/\*[\s\S]*?\*\//g, '').trim() === selector)
   if (!match) throw new Error(`No rule ${selector}`)
   return match[2]
}

/** The ratios (`N:1`) in the comment on a role's declaration. */
function commentRatios(body: string, role: Role): number[] {
   const line = body.split('\n').find(text => text.trim().startsWith(`${roleVariable(role)}:`))
   if (line === undefined) throw new Error(`No ${roleVariable(role)}`)
   const comment = /\/\*([\s\S]*?)\*\//.exec(line)?.[1] ?? ''
   return Array.from(comment.matchAll(/(\d+(?:\.\d+)?):1/g), match => Number(match[1]))
}

/** The lowest ratio of a check across both tones of a theme, rounded down to one decimal. */
function promisedRatio(theme: PaletteTheme, id: CheckId): number {
   const ratios = TONES.map(tone => checkPalette(DEFAULT_TABLES[theme][tone], theme).find(check => check.id === id)!.ratio)
   return Math.floor(Math.min(...ratios) * 10) / 10
}

describe('the contrast comments in index.css', () => {
   for (const theme of ['dark', 'light'] as const) {
      it(`give the lowest ratio the checks find in either tone, ${theme}`, () => {
         const body = ruleBody(RULES[theme])
         for (const { role, checks } of COMMENTED) {
            expect(commentRatios(body, role), `${theme} ${roleVariable(role)}`).toEqual(checks.map(id => promisedRatio(theme, id)))
         }
      })
   }
})
