import { describe, expect, it } from 'vitest'

import { translations } from '../../i18n'

// The tree's strings in French: every one of scene 15's (typstTree...) has its French twin with the same placeholders,
// is not left in English, and keeps its accents. The French invoice itself is the tree-fr golden (accents in the header
// cells, the outline in letters), compiled by the native suite and held by treeGate.test.ts and the stock check.

const english = translations.en as Record<string, string>
const french = translations.fr as Record<string, string>
const KEYS = Object.keys(english).filter(key => key.startsWith('typstTree'))

function placeholders(text: string): string[] {
   return (text.match(/\{[a-zA-Z]+\}/g) ?? []).sort()
}

const EM_DASH = String.fromCharCode(0x2014)

// Words that read the same in both languages, or strings with no letters to translate.
const SAME_IN_BOTH = new Set(['typstTreeChipOutlineMeta'])

// A French word spelled without the accent it takes, as a typing slip would leave it.
const UNACCENTED = /\b(Elements?|elements?|sous-elements?|Numero|numero|hierarchique|Reglages?|reglages?|Regles?|regles?|Masquee|Supprime|Repeter|Imbrique|Integres?|Desormais|desormais|Generer|apres|a regler|Deja|Premier niveau)\b/

describe('the tree strings in French', () => {
   it('are many, and every one has its twin', () => {
      expect(KEYS.length).toBeGreaterThan(80)
      for (const key of KEYS) expect(typeof french[key], key).toBe('string')
   })

   it.each(KEYS)('%s keeps its placeholders, is not English, has no em dash and no unaccented slip', key => {
      expect(placeholders(french[key]), key).toEqual(placeholders(english[key]))
      if (!SAME_IN_BOTH.has(key)) expect(french[key], key).not.toBe(english[key])
      expect(french[key]).not.toContain(EM_DASH)
      expect(english[key]).not.toContain(EM_DASH)
      expect(french[key], key).not.toMatch(UNACCENTED)
   })

   it('carries accents where the French needs them', () => {
      const accented = KEYS.filter(key => /[àâçéèêëîïôûùü]/i.test(french[key]))
      expect(accented.length).toBeGreaterThan(40)
      expect(french.typstTreeNestField).toBe('Éléments imbriqués')
      expect(french.typstTreeHiddenCue).toContain('Masquée')
   })
})
