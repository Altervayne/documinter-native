import { describe, expect, it } from 'vitest'

import { translations } from '../i18n'
import { pageBreakPlanOf, planPageBreakReplacement, rawErrorSentence, rawPageEffectOf } from './rawPageEffects'

const en = translations.en
const fr = translations.fr

// The words Typst refuses a page effect with inside a block, as pinned by src-tauri/src/typst_raw_nodes_tests.rs.
const PAGE_BREAK_MESSAGE = 'pagebreaks are not allowed inside of containers'
const PAGE_SET_MESSAGE = 'page configuration is not allowed inside of containers'

describe('rawPageEffectOf', () => {
   it('names the two refusals Typst words for a page effect inside a block', () => {
      expect(rawPageEffectOf(PAGE_BREAK_MESSAGE)).toBe('pageBreak')
      expect(rawPageEffectOf(PAGE_SET_MESSAGE)).toBe('pageSet')
   })

   it('leaves every other message alone', () => {
      expect(rawPageEffectOf('unclosed delimiter')).toBeNull()
      expect(rawPageEffectOf('')).toBeNull()
   })
})

describe('rawErrorSentence', () => {
   it('words a page break and a page set rule in the app\'s sentences, in each language', () => {
      expect(rawErrorSentence(PAGE_BREAK_MESSAGE, en)).toBe('Page breaks belong to the flow: use a Page break block.')
      expect(rawErrorSentence(PAGE_SET_MESSAGE, en)).toBe('Page size and margins belong to the page template.')
      expect(rawErrorSentence(PAGE_BREAK_MESSAGE, fr)).toBe('Les sauts de page appartiennent au flux : utilisez un bloc Saut de page.')
      expect(rawErrorSentence(PAGE_SET_MESSAGE, fr)).toBe('Le format et les marges de la page appartiennent au modèle de page.')
   })

   it('asks for the code around a page break to move out first when only that keeps the break in place', () => {
      expect(rawErrorSentence(PAGE_BREAK_MESSAGE, en, true)).toBe('Move the code before or after the page break out of this block, then replace it with a Page break block.')
      expect(rawErrorSentence(PAGE_BREAK_MESSAGE, fr, true)).toBe('Sortez de ce bloc le code placé avant ou après le saut de page, puis remplacez-le par un bloc Saut de page.')
      expect(rawErrorSentence(PAGE_SET_MESSAGE, en, true)).toBe('Page size and margins belong to the page template.')
      expect(rawErrorSentence('unclosed delimiter', en, true)).toBe('unclosed delimiter')
   })

   it('falls back to Typst\'s own text for a message it does not know, never to nothing', () => {
      expect(rawErrorSentence('unclosed delimiter', en)).toBe('unclosed delimiter')
      expect(rawErrorSentence('a new refusal of a later Typst', fr)).toBe('a new refusal of a later Typst')
   })
})

describe('pageBreakPlanOf', () => {
   it('says why a source offers no replacement', () => {
      expect(pageBreakPlanOf('#rect()\n#pagebreak()\n#circle()')).toBe('codeOnBothSides')
      expect(pageBreakPlanOf('#pagebreak(weak: true)\n#rect()')).toBe('noCall')
      expect(pageBreakPlanOf('#rect()')).toBe('noCall')
      expect(pageBreakPlanOf('#pagebreak()\n#rect()')).toEqual({ placement: 'before', source: '#rect()' })
   })
})

describe('planPageBreakReplacement', () => {
   it('puts the break before the block when only blank text comes before the call, and keeps the rest', () => {
      expect(planPageBreakReplacement('\n  \n#pagebreak()\n#rect(width: 1cm)\n')).toEqual({ placement: 'before', source: '\n  \n#rect(width: 1cm)\n' })
   })

   it('counts comments as blank, before and after', () => {
      expect(planPageBreakReplacement('// a chart\n/* new page */\n#pagebreak()\n#rect()')).toEqual({ placement: 'before', source: '// a chart\n/* new page */\n#rect()' })
      expect(planPageBreakReplacement('#rect()\n#pagebreak()\n// done')).toEqual({ placement: 'after', source: '#rect()\n// done' })
   })

   it('puts the break after the block when only blank text comes after the call', () => {
      expect(planPageBreakReplacement('#rect()\n#set align(center)\n#pagebreak()\n\n')).toEqual({ placement: 'after', source: '#rect()\n#set align(center)\n\n' })
   })

   it('replaces the block when the source is the call alone', () => {
      expect(planPageBreakReplacement('#pagebreak()')).toEqual({ placement: 'only', source: '' })
      expect(planPageBreakReplacement('\n#pagebreak()\n')).toEqual({ placement: 'only', source: '\n' })
   })

   it('keeps the comments of a source that is a call and comments, so the block stays', () => {
      expect(planPageBreakReplacement('// note\n#pagebreak()')).toEqual({ placement: 'before', source: '// note\n' })
   })

   it('offers nothing with code on both sides', () => {
      expect(planPageBreakReplacement('#rect()\n#pagebreak()\n#circle()')).toBeNull()
      expect(planPageBreakReplacement('text #pagebreak() text')).toBeNull()
   })

   it('cuts only the call that qualifies, leaving another for the next pass', () => {
      expect(planPageBreakReplacement('#pagebreak()\n#rect()\n#pagebreak()\n#circle()')).toEqual({ placement: 'before', source: '#rect()\n#pagebreak()\n#circle()' })
      expect(planPageBreakReplacement('#rect()\n#pagebreak()\n#circle()\n#pagebreak()')).toEqual({ placement: 'after', source: '#rect()\n#pagebreak()\n#circle()\n' })
   })

   it('skips a call written inside a comment, and a call with arguments', () => {
      expect(planPageBreakReplacement('// #pagebreak()\n#rect()')).toBeNull()
      expect(planPageBreakReplacement('#pagebreak(weak: true)\n#rect()')).toBeNull()
   })

   it('takes a call that shares its line with a trailing comment, leaving the comment', () => {
      expect(planPageBreakReplacement('#pagebreak() // new page\n#rect()')).toEqual({ placement: 'before', source: ' // new page\n#rect()' })
   })
})
