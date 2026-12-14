import { describe, expect, it } from 'vitest'

import { translations } from '../../i18n'
import { pasteAvailability } from './menuState'
import type { PasteRefusal } from './paste'

const t = translations.en
const french = translations.fr

describe('what the Paste row shows', () => {
   it('is usable while the clipboard has not been looked at, and while it holds blocks nothing refuses', () => {
      expect(pasteAvailability('unknown', null, null, t)).toEqual({ allowed: true })
      expect(pasteAvailability('nodes', null, null, t)).toEqual({ allowed: true })
   })

   it('says there is nothing to paste when the clipboard holds no blocks, ahead of any placement', () => {
      const expected = { allowed: false, hint: 'Nothing to paste', title: 'Nothing to paste: the clipboard holds no blocks.' }
      expect(pasteAvailability('none', null, null, t)).toEqual(expected)
      expect(pasteAvailability('other', null, 'insideRepeat', t)).toEqual(expected)
   })

   it('names the refusal of the spot as the hint and the full sentence as the tooltip', () => {
      const cases: [PasteRefusal, string | undefined][] = [
         ['topLevelOnly', 'Between top-level blocks only'],
         ['insideRepeat', 'Inside a Repeat'],
         ['onlyInTemplates', 'Page templates only'],
         ['notInTemplates', 'Not in a page template'],
         ['other', undefined],
      ]
      for (const [refusal, hint] of cases) {
         const shown = pasteAvailability('nodes', null, refusal, t)
         expect(shown).toMatchObject({ allowed: false, hint })
         expect(shown.allowed ? '' : shown.title).toMatch(/^Cannot paste here/)
      }
   })

   it('names blocks from a newer Documinter and blocks it cannot read, but leaves a failed read to the paste', () => {
      expect(pasteAvailability('nodes', { status: 'newer', version: 9 }, null, t)).toMatchObject({ allowed: false, hint: 'Made by a newer Documinter' })
      expect(pasteAvailability('nodes', { status: 'malformed' }, null, t)).toMatchObject({ allowed: false, hint: 'Cannot be read' })
      expect(pasteAvailability('nodes', { status: 'tooLarge' }, null, t)).toMatchObject({ allowed: false, hint: 'Cannot be read' })
      expect(pasteAvailability('nodes', { status: 'nothing' }, null, t)).toMatchObject({ allowed: false, hint: 'Nothing to paste' })
      expect(pasteAvailability('nodes', { status: 'failed', reason: 'NotAllowedError' }, null, t)).toEqual({ allowed: true })
   })

   it('names Documint blocks on the clipboard, in both languages', () => {
      expect(pasteAvailability('blocks', null, null, t)).toEqual({ allowed: true })
      expect(pasteAvailability('blocks', { status: 'foreignBlocks' }, null, t)).toMatchObject({ allowed: false, hint: 'Documint blocks' })
      expect(pasteAvailability('blocks', { status: 'foreignBlocks' }, null, french)).toMatchObject({ hint: 'Blocs Documint' })
   })

   it('speaks French', () => {
      expect(pasteAvailability('none', null, null, french)).toMatchObject({ hint: 'Rien à coller' })
      expect(pasteAvailability('nodes', null, 'notInTemplates', french)).toMatchObject({ hint: 'Pas dans un modèle de page' })
   })
})
