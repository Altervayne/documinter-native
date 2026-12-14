import { describe, expect, it } from 'vitest'

import { translations } from '../../i18n'
import { copiedMessage, cutMessage, pastedMessage, refusalMessage, unreadableMessage } from './messages'
import type { PasteRefusal, PasteResult } from './paste'
import type { NodesRead } from './transfer'

const t = translations.en

function result(extra: Partial<PasteResult> = {}): PasteResult {
   return {
      document: { styles: { base: 'plain' }, masters: [], flow: [], assets: {} },
      touched: ['a'], selected: 'a', unknownFields: [], unknownRules: 0, droppedMasters: [],
      ...extra,
   }
}

describe('the copy and cut toasts', () => {
   it('count the blocks only when there is more than the block', () => {
      expect(copiedMessage(1, t)).toBe('Block copied')
      expect(copiedMessage(3, t)).toBe('3 blocks copied (the block and its placed items)')
      expect(cutMessage(1, t)).toBe('Block cut')
      expect(cutMessage(2, t)).toBe('2 blocks cut (the block and its placed items)')
   })
})

describe('the paste toast', () => {
   it('says only that the block landed when nothing needs a look', () => {
      expect(pastedMessage(result(), 1, t)).toEqual({ text: 'Block pasted', hasNotes: false })
      expect(pastedMessage(result(), 2, t).text).toBe('2 blocks pasted')
   })

   it('counts undeclared fields, the rules reading them, missing templates and pruned chips and bindings', () => {
      const message = pastedMessage(result({
         unknownFields: ['a', 'b'], unknownRules: 1, droppedMasters: ['Wide'], pruned: 3, prunedBindings: 1,
      }), 1, t)
      expect(message.hasNotes).toBe(true)
      expect(message.text).toBe(
         'Block pasted. It reads 2 data fields this document does not declare. 1 visibility rule reads one of them and may hide the block. '
         + 'The page template "Wide" is not in this document, so the page break no longer switches to it. '
         + '3 item chips were removed: they read arrays this place does not repeat over. '
         + '1 property stopped reading from the data and prints its own value again.',
      )
   })

   it('names the missing templates together and counts a lone field and a lone chip', () => {
      const text = pastedMessage(result({ unknownFields: ['a'], droppedMasters: ['Wide', 'Cover'], pruned: 1 }), 1, t).text
      expect(text).toContain('It reads 1 data field this document does not declare.')
      expect(text).toContain('2 page templates are not in this document (Wide, Cover)')
      expect(text).toContain('1 item chip was removed')
   })

   it('says nothing of rules when no field is unknown', () => {
      expect(pastedMessage(result({ unknownRules: 2 }), 1, t).hasNotes).toBe(false)
   })

   it('keeps a template name that holds a placeholder as it is', () => {
      expect(pastedMessage(result({ droppedMasters: ['{count} $&'] }), 1, t).text).toContain('"{count} $&"')
   })
})

describe('the refusals and failed reads', () => {
   it('give every refusal its own sentence in both languages', () => {
      const refusals: PasteRefusal[] = ['topLevelOnly', 'insideRepeat', 'onlyInTemplates', 'notInTemplates', 'other']
      for (const language of [translations.en, translations.fr]) {
         const sentences = refusals.map(refusal => refusalMessage(refusal, language))
         expect(new Set(sentences).size).toBe(refusals.length)
      }
   })

   it('say what a read that gave no payload found', () => {
      const reads: Exclude<NodesRead, { status: 'ok' }>[] = [
         { status: 'nothing' }, { status: 'formatLost' }, { status: 'newer', version: 9 }, { status: 'malformed' },
         { status: 'tooLarge' }, { status: 'failed', reason: 'NotAllowedError' }, { status: 'foreignBlocks' },
      ]
      const sentences = reads.map(read => unreadableMessage(read, t))
      expect(new Set(sentences).size).toBe(reads.length)
      expect(sentences[5]).toBe('The clipboard could not be read (NotAllowedError).')
      expect(sentences[1]).toContain('could not be read')
      expect(sentences[6]).toBe('Documint blocks cannot be pasted into a Typst document yet.')
   })
})
