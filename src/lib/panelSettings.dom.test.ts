// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from 'vitest'

import {
   BLOCKS_CATEGORY_CHOICE, CONDITIONALS_GROUPING_CHOICE, DATA_FOLDS_CHOICE, MAX_STORED_FOLDS, PRESENTATION_SPACING_LINKED_CHOICE,
   RULE_TYPST_OPEN_CHOICE, STRUCTURE_FOLDS_CHOICE, readStoredChoice, writeStoredChoice,
} from './panelSettings'

// The panel choices kept across sessions: each written choice reads back, and a missing, unreadable or invalid
// stored value reads as the default.

beforeEach(() => {
   localStorage.clear()
})

describe('stored panel choices', () => {
   it('read their defaults when nothing is stored', () => {
      expect(readStoredChoice(BLOCKS_CATEGORY_CHOICE)).toBe('all')
      expect(readStoredChoice(CONDITIONALS_GROUPING_CHOICE)).toBe('target')
      expect(readStoredChoice(PRESENTATION_SPACING_LINKED_CHOICE)).toBe(true)
      expect(readStoredChoice(RULE_TYPST_OPEN_CHOICE)).toBe(false)
      expect([...readStoredChoice(STRUCTURE_FOLDS_CHOICE)]).toEqual([])
      expect([...readStoredChoice(DATA_FOLDS_CHOICE)]).toEqual([])
   })

   it('read back what was written', () => {
      writeStoredChoice(BLOCKS_CATEGORY_CHOICE, 'layout')
      writeStoredChoice(CONDITIONALS_GROUPING_CHOICE, 'field')
      writeStoredChoice(PRESENTATION_SPACING_LINKED_CHOICE, false)
      writeStoredChoice(RULE_TYPST_OPEN_CHOICE, true)
      writeStoredChoice(STRUCTURE_FOLDS_CHOICE, new Set(['master-1:every', 'master-1:first']))
      writeStoredChoice(DATA_FOLDS_CHOICE, new Set(['client', 'client.address']))
      expect(readStoredChoice(BLOCKS_CATEGORY_CHOICE)).toBe('layout')
      expect(readStoredChoice(CONDITIONALS_GROUPING_CHOICE)).toBe('field')
      expect(readStoredChoice(PRESENTATION_SPACING_LINKED_CHOICE)).toBe(false)
      expect(readStoredChoice(RULE_TYPST_OPEN_CHOICE)).toBe(true)
      expect([...readStoredChoice(STRUCTURE_FOLDS_CHOICE)]).toEqual(['master-1:every', 'master-1:first'])
      expect([...readStoredChoice(DATA_FOLDS_CHOICE)]).toEqual(['client', 'client.address'])
   })

   it('fall back to the default on a bad stored value', () => {
      localStorage.setItem(BLOCKS_CATEGORY_CHOICE.key, JSON.stringify('everything'))
      localStorage.setItem(CONDITIONALS_GROUPING_CHOICE.key, '{not json')
      localStorage.setItem(PRESENTATION_SPACING_LINKED_CHOICE.key, JSON.stringify('yes'))
      localStorage.setItem(STRUCTURE_FOLDS_CHOICE.key, JSON.stringify({ folded: true }))
      localStorage.setItem(DATA_FOLDS_CHOICE.key, JSON.stringify(['client', 4, null, 'total']))
      expect(readStoredChoice(BLOCKS_CATEGORY_CHOICE)).toBe('all')
      expect(readStoredChoice(CONDITIONALS_GROUPING_CHOICE)).toBe('target')
      expect(readStoredChoice(PRESENTATION_SPACING_LINKED_CHOICE)).toBe(true)
      expect([...readStoredChoice(STRUCTURE_FOLDS_CHOICE)]).toEqual([])
      expect([...readStoredChoice(DATA_FOLDS_CHOICE)]).toEqual(['client', 'total'])
   })

   it('read the Typst disclosure state an older build stored as plain text', () => {
      localStorage.setItem(RULE_TYPST_OPEN_CHOICE.key, 'true')
      expect(readStoredChoice(RULE_TYPST_OPEN_CHOICE)).toBe(true)
   })

   it('keep only the most recent folds', () => {
      const folds = new Set(Array.from({ length: MAX_STORED_FOLDS + 5 }, (_, index) => `path-${index}`))
      writeStoredChoice(DATA_FOLDS_CHOICE, folds)
      const stored = [...readStoredChoice(DATA_FOLDS_CHOICE)]
      expect(stored).toHaveLength(MAX_STORED_FOLDS)
      expect(stored[0]).toBe('path-5')
      expect(stored.at(-1)).toBe(`path-${MAX_STORED_FOLDS + 4}`)
   })
})
