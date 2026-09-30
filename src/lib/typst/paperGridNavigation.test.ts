import { describe, expect, it } from 'vitest'

import { translations } from '../i18n'
import { paperChoiceName } from './paperCatalog'
import { movePaperFocus, PAPER_CARD_ORDER, typeAheadPaper } from './paperGridNavigation'
import type { PaperChoiceId } from './paperCatalog'
import type { PaperGridFocus, PaperGridKey } from './paperGridNavigation'

function walk(from: PaperChoiceId, ...keys: PaperGridKey[]): PaperGridFocus {
   return keys.reduce<PaperGridFocus>((focus, key) => movePaperFocus(focus, key), { id: from })
}

const english = (id: PaperChoiceId) => paperChoiceName(id, translations.en)
const french = (id: PaperChoiceId) => paperChoiceName(id, translations.fr)

describe('the paper grid keyboard', () => {
   it('moves Left and Right in reading order, stopping at the ends', () => {
      expect(walk('a4', 'ArrowRight').id).toBe('a5')
      expect(walk('iso-b5', 'ArrowRight').id).toBe('us-letter')
      expect(walk('us-letter', 'ArrowLeft').id).toBe('iso-b5')
      expect(walk('eu-business-card', 'ArrowRight').id).toBe('custom')
      expect(walk('a3', 'ArrowLeft').id).toBe('a3')
      expect(walk('custom', 'ArrowRight').id).toBe('custom')
   })

   it('keeps the column Up and Down, a short row taking its last card', () => {
      expect(walk('a4', 'ArrowDown').id).toBe('us-legal')
      expect(walk('iso-b5', 'ArrowDown').id).toBe('us-executive')
      expect(walk('us-executive', 'ArrowDown').id).toBe('iso-c5')
      expect(walk('dl', 'ArrowUp', 'ArrowUp').id).toBe('a5')
      expect(walk('a3', 'ArrowUp').id).toBe('a3')
   })

   it('goes down to Custom from the last paper row and back up to the column it came from', () => {
      expect(walk('iso-c5', 'ArrowDown')).toEqual({ id: 'custom', column: 3 })
      expect(walk('iso-c5', 'ArrowDown', 'ArrowUp').id).toBe('iso-c5')
      expect(walk('presentation-4-3', 'ArrowDown', 'ArrowDown', 'ArrowUp').id).toBe('presentation-4-3')
      expect(walk('custom', 'ArrowUp').id).toBe('presentation-16-9')
   })

   it('goes to the first and last card on Home and End', () => {
      expect(walk('us-legal', 'Home').id).toBe('a3')
      expect(walk('us-legal', 'End').id).toBe(PAPER_CARD_ORDER[PAPER_CARD_ORDER.length - 1])
      expect(walk('us-legal', 'End').id).toBe('custom')
   })

   it('cycles a repeated letter and refines a longer query', () => {
      expect(typeAheadPaper('b', 'a4', english)).toBe('iso-b5')
      expect(typeAheadPaper('bb', 'iso-b5', english)).toBe('eu-business-card')
      expect(typeAheadPaper('bbb', 'eu-business-card', english)).toBe('iso-b5')
      expect(typeAheadPaper('a', 'a4', english)).toBe('a5')
      expect(typeAheadPaper('a4', 'a5', english)).toBe('a4')
      expect(typeAheadPaper('let', 'a4', english)).toBe('us-letter')
      expect(typeAheadPaper('16', 'a4', english)).toBe('presentation-16-9')
      expect(typeAheadPaper('c', 'eu-business-card', english)).toBe('custom')
      expect(typeAheadPaper('z', 'a4', english)).toBeNull()
      expect(typeAheadPaper('p', 'a4', french)).toBe('custom')
      expect(typeAheadPaper('d', 'a4', french)).toBe('dl')
   })
})
