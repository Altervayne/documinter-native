import { describe, it, expect } from 'vitest'
import { translations } from '../../i18n'
import { sampleTreeProblems, treeProblemMessage } from './sampleProblems'
import type { DataField, NumberingRules, PressLayer } from '../model/types'

// ############
// # FIXTURES #
// ############

function lineFields(total: Partial<DataField> = { format: 'money', currency: 'EUR' }): DataField[] {
   return [
      { key: 'label', type: 'string' },
      { key: 'qty', type: 'number' },
      { key: 'total', type: 'number', ...total },
      { key: 'sub_lines', type: 'array', itemType: 'object', recursive: true },
   ]
}

function press(fields: DataField[] = lineFields()): PressLayer {
   return { fields: [{ key: 'title', type: 'string' }, { key: 'lines', type: 'array', itemType: 'object', fields }], samples: [] }
}

function sample(lines: unknown[]): string {
   return JSON.stringify({ title: 'Invoice', lines })
}

/** A sample whose lines nest `depth` levels deep, one item per level, every total 1. */
function deepSample(depth: number): string {
   let item: Record<string, unknown> = { label: `level ${depth}`, qty: 1, total: 1 }
   for (let level = depth - 1; level >= 1; level -= 1) item = { label: `level ${level}`, qty: 1, total: 1, sub_lines: [item] }
   return sample([item])
}

const NARROW_SPACE = ' '

// ##########
// # CHECKS #
// ##########

describe('the sum check of a tree', () => {
   it('flags a parent whose money total is not its sub-items sum, at every depth', () => {
      const json = sample([
         { label: 'Binding', qty: 1, total: 300, sub_lines: [
            { label: 'Paper', qty: 2, total: 100 },
            { label: 'Sewn text block', qty: 1, total: 560, sub_lines: [{ label: 'Thread', qty: 3, total: 540 }] },
         ] },
         { label: 'Delivery', qty: 1, total: 20 },
      ])
      const problems = sampleTreeProblems(press(), json)
      expect(problems).toEqual([
         { kind: 'treeSum', field: 'lines[].total', path: 'lines[0].total', steps: ['lines', 0, 'total'], outline: '1', name: 'Binding', label: 'total', digits: 2, total: '300.00', sum: '660.00' },
         { kind: 'treeSum', field: 'lines[].total', path: 'lines[0].sub_lines[1].total', steps: ['lines', 0, 'sub_lines', 1, 'total'], outline: '1.2', name: 'Sewn text block', label: 'total', digits: 2, total: '560.00', sum: '540.00' },
      ])
      expect(treeProblemMessage(problems[1], translations.en, 'en')).toBe('Sewn text block (1.2): total 560.00, its sub-items add up to 540.00. The page prints the data as it is.')
      expect(treeProblemMessage(problems[1], translations.fr, 'fr')).toBe('Sewn text block (1.2) : total 560,00, ses sous-éléments totalisent 540,00. La page imprime les données telles quelles.')
   })

   it('compares exactly at the declared digits, never through floats', () => {
      expect(sampleTreeProblems(press(), sample([{ label: 'a', total: 0.3, sub_lines: [{ total: 0.1 }, { total: 0.2 }] }]))).toEqual([])
      expect(sampleTreeProblems(press(), sample([{ label: 'a', total: '0.02', sub_lines: [{ total: 0.005 }, { total: '0.005' }] }]))).toEqual([])
      const rounded = sampleTreeProblems(press(), sample([{ label: 'a', total: 0.01, sub_lines: [{ total: 0.005 }, { total: 0.005 }] }]))
      expect(rounded.map(problem => problem.kind === 'treeSum' && [problem.total, problem.sum])).toEqual([['0.01', '0.02']])
      const whole = press(lineFields({ format: 'money', digits: 0 }))
      expect(sampleTreeProblems(whole, sample([{ label: 'a', total: 3, sub_lines: [{ total: 1.4 }, { total: 1.6 }] }]))).toEqual([])
      const wholeOff = sampleTreeProblems(whole, sample([{ label: 'a', total: 3, sub_lines: [{ total: 1.4 }, { total: 1.4 }] }]))
      expect(wholeOff.map(problem => problem.kind === 'treeSum' && [problem.total, problem.sum])).toEqual([['3', '2']])
   })

   it('checks an amount field as a money one, and never a plain number', () => {
      const json = sample([{ label: 'a', qty: 5, total: 10, sub_lines: [{ qty: 1, total: 4 }, { qty: 1, total: 4 }] }])
      expect(sampleTreeProblems(press(lineFields({ format: 'amount' })), json)).toHaveLength(1)
      expect(sampleTreeProblems(press(lineFields({})), json)).toEqual([])
      expect(sampleTreeProblems(press(lineFields({ format: 'percent' })), json)).toEqual([])
   })

   it('checks nothing where a sub-item lacks a value, or where an item has no sub-items', () => {
      expect(sampleTreeProblems(press(), sample([{ label: 'a', total: 10, sub_lines: [{ total: 4 }, { label: 'no total' }] }]))).toEqual([])
      expect(sampleTreeProblems(press(), sample([{ label: 'a', total: 10, sub_lines: [{ total: 4 }, { total: null }] }]))).toEqual([])
      expect(sampleTreeProblems(press(), sample([{ label: 'a', total: 10, sub_lines: [{ total: 4 }, { total: 'four' }] }]))).toEqual([])
      expect(sampleTreeProblems(press(), sample([{ label: 'a', total: 10, sub_lines: null }, { label: 'b', total: 1, sub_lines: [] }]))).toEqual([])
      expect(sampleTreeProblems(press(), sample([{ label: 'a', sub_lines: [{ total: 4 }] }]))).toEqual([])
   })

   it('names a parent without text by its outline', () => {
      const [problem] = sampleTreeProblems(press(), sample([{ total: 10, sub_lines: [{ total: 4 }] }]))
      expect(problem).toMatchObject({ name: null, outline: '1' })
      expect(treeProblemMessage(problem, translations.en, 'en')).toBe('1: total 10.00, its sub-items add up to 4.00. The page prints the data as it is.')
      expect(treeProblemMessage(problem, translations.fr, 'fr')).toBe('1 : total 10,00, ses sous-éléments totalisent 4,00. La page imprime les données telles quelles.')
   })

   it('names the field by its label, and writes large amounts grouped', () => {
      const [problem] = sampleTreeProblems(press(lineFields({ format: 'money', label: 'Amount' })), sample([{ label: 'a', total: 12000, sub_lines: [{ total: 11000.5 }] }]))
      expect(treeProblemMessage(problem, translations.en, 'en')).toBe('a (1): Amount 12,000.00, its sub-items add up to 11,000.50. The page prints the data as it is.')
      expect(treeProblemMessage(problem, translations.fr, 'fr')).toBe(`a (1) : Amount 12${NARROW_SPACE}000,00, ses sous-éléments totalisent 11${NARROW_SPACE}000,50. La page imprime les données telles quelles.`)
   })
})

describe('the depth check of a tree', () => {
   it('counts the items deeper than four levels and names their outlines', () => {
      const problems = sampleTreeProblems(press(), deepSample(6))
      expect(problems).toEqual([{ kind: 'treeDeep', field: 'lines[].sub_lines', path: 'lines[0].sub_lines[0].sub_lines[0].sub_lines[0].sub_lines[0]', steps: ['lines', 0, 'sub_lines', 0, 'sub_lines', 0, 'sub_lines', 0, 'sub_lines', 0], count: 2, outlines: ['1.1.1.1.1', '1.1.1.1.1.1'] }])
      expect(treeProblemMessage(problems[0], translations.en, 'en')).toBe('2 items are deeper than 4 levels. They all print; the indent stops growing at level 6.')
      expect(treeProblemMessage(problems[0], translations.fr, 'fr')).toBe('2 éléments sont plus profonds que 4 niveaux. Ils s\'impriment tous ; le retrait cesse de croître au niveau 6.')
      const [one] = sampleTreeProblems(press(), deepSample(5))
      expect(treeProblemMessage(one, translations.en, 'en')).toBe('1 item is deeper than 4 levels. It prints; the indent stops growing at level 6.')
      expect(treeProblemMessage(one, translations.fr, 'fr')).toBe('1 élément est plus profond que 4 niveaux. Il s\'imprime ; le retrait cesse de croître au niveau 6.')
      expect(sampleTreeProblems(press(), deepSample(4))).toEqual([])
   })

   it('walks 62 levels: 58 deep items, and every total adds up', () => {
      const problems = sampleTreeProblems(press(), deepSample(62))
      expect(problems).toHaveLength(1)
      expect(problems[0]).toMatchObject({ kind: 'treeDeep', count: 58 })
   })

   it('finds nothing without a recursive field, or in a text that is not JSON', () => {
      const flat = press([{ key: 'label', type: 'string' }, { key: 'total', type: 'number', format: 'money' }, { key: 'sub_lines', type: 'array', itemType: 'object', fields: [{ key: 'total', type: 'number', format: 'money' }] }])
      expect(sampleTreeProblems(flat, deepSample(8))).toEqual([])
      expect(sampleTreeProblems(press(), 'not json')).toEqual([])
   })

   it('checks each tree of a nested enclosing array', () => {
      const nested: PressLayer = { fields: [{ key: 'sections', type: 'array', itemType: 'object', fields: [{ key: 'lines', type: 'array', itemType: 'object', fields: lineFields() }] }], samples: [] }
      const json = JSON.stringify({ sections: [{ lines: [] }, { lines: [{ label: 'x', total: 5, sub_lines: [{ total: 4 }] }] }] })
      expect(sampleTreeProblems(nested, json)).toMatchObject([{ kind: 'treeSum', field: 'sections[].lines[].total', path: 'sections[1].lines[0].total', outline: '1' }])
   })
})

describe('the warnings under a custom numbering', () => {
   const rules: NumberingRules = {
      levels: [{ style: 'upperRoman', after: '.' }, { style: 'upperAlpha', parents: true, after: ')' }, { style: 'decimal', parents: true }, { style: 'lowerAlpha', parents: true }],
      join: '-',
   }

   it('asks for the numbering of the array the tree sits in', () => {
      const asked: string[] = []
      sampleTreeProblems(press(), deepSample(2), array => { asked.push(array); return 'numbers' })
      expect(asked).toEqual(['lines'])
      const nested: PressLayer = { fields: [{ key: 'sections', type: 'array', itemType: 'object', fields: [{ key: 'lines', type: 'array', itemType: 'object', fields: lineFields() }] }], samples: [] }
      const askedNested: string[] = []
      sampleTreeProblems(nested, JSON.stringify({ sections: [{ lines: [] }] }), array => { askedNested.push(array); return 'numbers' })
      expect(askedNested).toEqual(['sections[].lines'])
   })

   it('names the deep items by their printed numbers', () => {
      const [problem] = sampleTreeProblems(press(), deepSample(6), () => rules)
      expect(problem).toMatchObject({ kind: 'treeDeep', count: 2, outlines: ['I-A-1-a-a', 'I-A-1-a-a-a'] })
      expect(treeProblemMessage(problem, translations.en, 'en')).toBe('2 items are deeper than 4 levels. They all print; the indent stops growing at level 6.')
   })

   it('names a parent of the sum check by its printed number, in the words of the language', () => {
      const json = sample([
         { label: 'Binding', qty: 1, total: 300, sub_lines: [
            { label: 'Paper', qty: 2, total: 100 },
            { label: 'Sewn text block', qty: 1, total: 560, sub_lines: [{ label: 'Thread', qty: 3, total: 540 }] },
         ] },
      ])
      const problems = sampleTreeProblems(press(), json, () => rules)
      expect(problems.map(problem => problem.kind === 'treeSum' && problem.outline)).toEqual(['I.', 'I-B)'])
      expect(treeProblemMessage(problems[1], translations.en, 'en')).toBe('Sewn text block (I-B)): total 560.00, its sub-items add up to 540.00. The page prints the data as it is.')
      expect(treeProblemMessage(problems[1], translations.fr, 'fr')).toBe('Sewn text block (I-B)) : total 560,00, ses sous-éléments totalisent 540,00. La page imprime les données telles quelles.')
      const lettered = sampleTreeProblems(press(), json, () => 'letters')
      expect(lettered.map(problem => problem.kind === 'treeSum' && problem.outline)).toEqual(['1', '1.b'])
   })

   it('names an item whose level prints no number by its decimal path', () => {
      const json = sample([{ label: 'a', total: 10, sub_lines: [{ total: 4, sub_lines: [{ total: 3 }] }] }])
      const hidden: NumberingRules = { levels: [{ style: 'decimal' }, { style: 'none' }], deeper: 'none' }
      const problems = sampleTreeProblems(press(), json, () => hidden)
      expect(problems.map(problem => problem.kind === 'treeSum' && problem.outline)).toEqual(['1', '1.1'])
      expect(treeProblemMessage(problems[1], translations.en, 'en')).toBe('1.1: total 4.00, its sub-items add up to 3.00. The page prints the data as it is.')
   })
})
