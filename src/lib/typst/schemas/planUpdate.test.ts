import { describe, expect, it } from 'vitest'

import { FIELD_CHIP_TEXT } from '../../inline'
import { fieldAt } from '../model/dataPath'
import { allOf, compare, styleRule, visibility } from '../model/fixtures'
import { reparentField } from '../model/pressFieldMoves'
import { addField, fieldUsages, removeField, renameField, updateField } from '../model/pressFieldOperations'
import { planUpdate, updateRowKey } from './planUpdate'
import { schemaDifferences } from './schemaDifferences'
import { buildFollowingFixture, following, idsByPath, linkTo, list, object, pathsOf, text, usageKinds, versionOf } from './schemaFixtures'

import type { InlineContent } from '../../../types'
import type { BlockNode, DataField, FlowNode, TypstDocument } from '../model/types'
import type { UpdateAnswers, UpdatePlan, UpdateRow } from './planUpdate'

function rowsOf(plan: UpdatePlan): string[] {
   return plan.rows.map(row => [updateRowKey(row.change), row.verdict, ...(row.reason === undefined ? [] : [row.reason]), ...(row.answer === 'schema' ? ['taken'] : [])].join(' '))
}

/** The plan and the document it leads to, which then has nothing left to update. */
function updated(document: TypstDocument, theirs: DataField[], answers: UpdateAnswers = {}): { plan: UpdatePlan; document: TypstDocument; paths: string[]; samples: unknown[] } {
   const plan = planUpdate(document, versionOf(theirs), answers)
   if (plan.result === null) throw new Error(`no result: ${rowsOf(plan).join(', ')}`)
   expect(plan.result.press?.schema).toEqual(linkTo(theirs, 2))
   expect(planUpdate(plan.result, versionOf(theirs))).toMatchObject({ rows: [], isReady: true })
   return { plan, document: plan.result, paths: pathsOf(plan.result.press!.fields), samples: plan.result.press!.samples.map(sample => JSON.parse(sample.json)) }
}

function chip(field: string): InlineContent {
   return [{ text: FIELD_CHIP_TEXT, field }]
}

function paragraph(id: string, more: Partial<BlockNode> = {}): BlockNode {
   return { kind: 'block', id, type: 'p', richText: [], ...more }
}

function printing(document: TypstDocument, ...flow: FlowNode[]): TypstDocument {
   return { ...document, flow }
}

// ##############
// # PROPERTIES #
// ##############

describe('one property changed on either side or both', () => {
   const base = [text('a'), object('one'), object('two'), object('three')]
   const properties: { kind: string; mine: (document: TypstDocument) => TypstDocument; theirs: DataField[]; same: DataField[]; read: (field: DataField | undefined, document: TypstDocument) => unknown; values: [mine: unknown, theirs: unknown] }[] = [
      {
         kind: 'renamed', mine: document => renameField(document, 'a', 'mine').document,
         theirs: [text('a', 'theirs'), ...base.slice(1)], same: [text('a', 'mine'), ...base.slice(1)],
         read: field => field?.key, values: ['mine', 'theirs'],
      },
      {
         kind: 'moved', mine: document => reparentField(document, 'a', 'one', 0).document,
         theirs: [object('one'), object('two', text('a')), object('three')], same: [object('one', text('a')), object('two'), object('three')],
         read: (_field, document) => pathsOf(document.press!.fields).find(path => path.endsWith('a')), values: ['one.a', 'two.a'],
      },
      {
         kind: 'retyped', mine: document => updateField(document, 'a', { type: 'number' }).document,
         theirs: [text('a', 'a', { type: 'date' }), ...base.slice(1)], same: [text('a', 'a', { type: 'number' }), ...base.slice(1)],
         read: field => field?.type, values: ['number', 'date'],
      },
      {
         kind: 'settings', mine: document => updateField(document, 'a', { label: 'Mine' }).document,
         theirs: [text('a', 'a', { label: 'Theirs' }), ...base.slice(1)], same: [text('a', 'a', { label: 'Mine' }), ...base.slice(1)],
         read: field => field?.label, values: ['Mine', 'Theirs'],
      },
   ]

   function fieldOf(document: TypstDocument): DataField | undefined {
      const path = Object.entries(idsByPath(document.press!.fields)).find(([, id]) => id === 'a')?.[0]
      return path === undefined ? undefined : fieldAt(document.press!.fields, path) ?? undefined
   }

   for (const { kind, mine, theirs, same, read, values } of properties) {
      const document = following(base, { a: 'x' })
      const readAt = (result: TypstDocument): unknown => read(fieldOf(result), result)

      it(`${kind}: only the schema applies, only the author is kept without a word`, () => {
         const applied = updated(document, theirs)
         expect(rowsOf(applied.plan)).toEqual([`${kind}:a applies taken`])
         expect(applied.plan.isReady).toBe(true)
         expect(readAt(applied.document)).toBe(values[1])
         const kept = updated(mine(document), [...base, text('fresh')])
         expect(rowsOf(kept.plan)).toEqual(['added:fresh applies taken'])
         expect(readAt(kept.document)).toBe(values[0])
      })

      it(`${kind}: both ask, the author's side chosen, and both the same ask nothing`, () => {
         const asked = updated(mine(document), theirs)
         expect(rowsOf(asked.plan)).toEqual([`${kind}:a question changedHere`])
         expect(asked.plan.isReady).toBe(false)
         expect(readAt(asked.document)).toBe(values[0])
         const answered = updated(mine(document), theirs, { [`${kind}:a`]: 'schema' })
         expect(answered.plan.isReady).toBe(false)
         expect(readAt(answered.document)).toBe(values[1])
         expect(updated(mine(document), same).plan).toMatchObject({ rows: [], isReady: true })
      })
   }

   it('settles each property of one field apart', () => {
      const document = renameField(following(base, { a: 'x' }), 'a', 'mine').document
      const { plan, document: result } = updated(document, [object('one', text('a', 'theirs', { label: 'A' })), object('two'), object('three')])
      expect(rowsOf(plan)).toEqual(['renamed:a question changedHere', 'moved:a applies taken', 'settings:a applies taken'])
      expect(fieldAt(result.press!.fields, 'one.mine')).toMatchObject({ schemaFieldId: 'a', label: 'A' })
   })

   it('leaves out settings the type kept here cannot carry', () => {
      const document = updateField(following([text('a', 'a', { type: 'date' })]), 'a', { type: 'boolean' }).document
      const { plan, document: result } = updated(document, [text('a', 'a', { type: 'number', format: 'money', currency: 'EUR' })])
      expect(rowsOf(plan)).toEqual(['retyped:a question changedHere'])
      expect(fieldAt(result.press!.fields, 'a')).toEqual({ key: 'a', type: 'boolean', schemaFieldId: 'a' })
   })
})

// #####################
// # NAMES AND PLACES  #
// #####################

describe('names that trade places', () => {
   it('swaps two, their samples and chips with them', () => {
      const document = printing(following([text('a'), text('b')], { a: 1, b: 2 }), paragraph('p', { richText: chip('a') }))
      const { document: result, samples, paths } = updated(document, [text('a', 'b'), text('b', 'a')])
      expect(paths).toEqual(['b', 'a'])
      expect(samples).toEqual([{ b: 1, a: 2 }])
      expect((result.flow[0] as BlockNode).richText).toEqual(chip('b'))
   })

   it('turns three around', () => {
      const { samples } = updated(following([text('a'), text('b'), text('c')], { a: 1, b: 2, c: 3 }), [text('a', 'b'), text('b', 'c'), text('c', 'a')])
      expect(samples).toEqual([{ b: 1, c: 2, a: 3 }])
   })

   it('swaps two across levels', () => {
      const { samples, paths } = updated(following([text('a', 'x'), object('o', text('b', 'x'))], { x: 1, o: { x: 2 } }), [text('b', 'x'), object('o', text('a', 'x'))])
      expect(paths).toEqual(['x', 'o', 'o.x'])
      expect(samples).toEqual([{ x: 2, o: { x: 1 } }])
   })

   it('turns a field and the one holding it inside out', () => {
      const { paths } = updated(following([object('outer', object('inner', text('a')))]), [object('inner', object('outer'), text('a'))])
      expect(paths).toEqual(['inner', 'inner.outer', 'inner.a'])
   })

   it('adds a field under a name another gives up', () => {
      const { samples, paths } = updated(following([text('a')], { a: 1 }), [text('new', 'a'), text('a', 'b')])
      expect(paths).toEqual(['a', 'b'])
      expect(samples).toEqual([{ b: 1 }])
   })

   it('adds an object under a name another gives up, and moves that one into it', () => {
      const { samples, paths } = updated(following([text('a', 'client')], { client: 'Lumen' }), [object('client', text('a', 'name'))])
      expect(paths).toEqual(['client', 'client.name'])
      expect(samples).toEqual([{ client: { name: 'Lumen' } }])
   })
})

describe('moves', () => {
   it('take a field out of an object that goes', () => {
      const document = printing(following([object('o', text('a'), text('b'))], { o: { a: 1, b: 2 } }), paragraph('p', { richText: chip('o.a') }))
      const { document: result, paths, samples } = updated(document, [text('a')])
      expect(paths).toEqual(['a'])
      expect(samples).toEqual([{ o: { b: 2 }, a: 1 }])
      expect((result.flow[0] as BlockNode).richText).toEqual(chip('a'))
   })

   it('across a list stand while nothing reads the field, and are blocked once something does', () => {
      const document = following([list('l', text('a'))], { l: [{ a: 1 }, { a: 2 }] })
      const theirs = [list('l'), text('a')]
      expect(updated(document, theirs).samples).toEqual([{ l: [{}, {}], a: 1 }])
      const read = printing(document, { kind: 'repeat', id: 'cards', array: 'l', body: [paragraph('p', { richText: chip('l[].a') })] } as FlowNode)
      const { plan, document: result, paths } = updated(read, theirs)
      expect(rowsOf(plan)).toEqual(['moved:a blocked readAcrossList'])
      expect(plan.isReady).toBe(false)
      expect(paths).toEqual(['l', 'l[].a'])
      expect(schemaDifferences(result).map(difference => difference.kind)).toEqual(['moved'])
   })

   it('are blocked into a field the author moved into this one', () => {
      const document = reparentField(following([object('a'), object('b')]), 'b', 'a', 0).document
      const { plan, paths } = updated(document, [object('b', object('a'))])
      expect(rowsOf(plan)).toEqual(['moved:a blocked changedHere'])
      expect(paths).toEqual(['a', 'a.b'])
   })

   it('are blocked into a field the author deleted', () => {
      const document = removeField(following([text('a'), object('o')]), 'o').document
      expect(rowsOf(updated(document, [object('o', text('a'))]).plan)).toEqual(['moved:a blocked parentGone'])
   })

   it('put a field at the schema\'s place and leave the author\'s order alone', () => {
      const document = addField(following([text('a'), text('b'), text('c'), object('o', text('d'))]), null, 1, { key: 'own', type: 'string' }).document
      const { paths } = updated(document, [text('first'), text('c'), text('a'), text('d'), text('fresh'), text('b'), object('o')])
      expect(paths).toEqual(['first', 'a', 'd', 'fresh', 'own', 'b', 'c', 'o'])
   })
})

describe('names that are taken', () => {
   it('by a sample: blocked, with the reason, and the rest applies', () => {
      const document = following([text('a'), text('b')], { a: 1 }, { a: 1, b: 2, c: 'held' })
      const { plan, paths, document: result } = updated(document, [text('a', 'c'), text('b', 'd')])
      expect(rowsOf(plan)).toEqual(['renamed:a blocked sampleHoldsKey', 'renamed:b applies taken'])
      expect(plan.isReady).toBe(false)
      expect(paths).toEqual(['a', 'd'])
      expect(schemaDifferences(result)).toHaveLength(1)
   })

   it('by the author\'s own field: blocked for a new one and for a renamed one', () => {
      const document = addField(following([text('a')]), null, 0, { key: 'own', type: 'number' }).document
      const { plan, paths } = updated(document, [text('a', 'own')])
      expect(rowsOf(plan)).toEqual(['renamed:a blocked takenKey'])
      expect(paths).toEqual(['own', 'a'])
      expect(rowsOf(updated(document, [text('a'), text('fresh', 'own')]).plan)).toEqual(['added:fresh blocked takenKey'])
   })

   it('by a field that kept its name: the one renamed gives way', () => {
      const document = renameField(following([text('a'), text('b')]), 'a', 'mine').document
      const { plan } = updated(document, [text('a', 'theirs'), text('b', 'mine')])
      expect(rowsOf(plan)).toEqual(['renamed:a question changedHere', 'renamed:b blocked takenKey'])
      const answered = updated(document, [text('a', 'theirs'), text('b', 'mine')], { 'renamed:a': 'schema' })
      expect(answered.paths).toEqual(['theirs', 'mine'])
   })
})

// ########################
// # ADDED AND DROPPED    #
// ########################

describe('added fields', () => {
   it('come with what is in them and with no sample value', () => {
      const { paths, samples } = updated(following([text('a')], { a: 1 }), [text('a'), object('o', text('b'), list('l', text('c')))])
      expect(paths).toEqual(['a', 'o', 'o.b', 'o.l', 'o.l[].c'])
      expect(samples).toEqual([{ a: 1 }])
   })

   it('have no place in a field the author deleted or gave another type, which holds nothing back', () => {
      const deleted = removeField(following([object('o', text('a'))]), 'o').document
      const { plan } = updated({ ...deleted, press: { ...deleted.press ?? { fields: [], samples: [] }, fields: [{ key: 'own', type: 'string' }], schema: linkTo([object('o', text('a'))]) } }, [object('o', text('a'), text('b'))])
      expect(rowsOf(plan)).toEqual(['added:b kept parentGone'])
      expect(plan.isReady).toBe(true)
      const retyped = updateField(following([object('o')]), 'o', { type: 'string' }).document
      expect(rowsOf(updated(retyped, [object('o', text('b'))]).plan)).toEqual(['added:b kept parentGone'])
   })

   it('fill a field that takes fields in the same version', () => {
      const { paths } = updated(following([text('o'), text('a')], { o: 'x', a: 1 }), [object('o', text('a'), text('b'))])
      expect(paths).toEqual(['o', 'o.a', 'o.b'])
   })
})

describe('fields the author deleted', () => {
   const base = [text('z'), object('o', text('a'), text('b'))]
   const document = removeField(following(base), 'o').document

   it('stay deleted, and are offered only when the schema changes them', () => {
      expect(rowsOf(updated(document, [...base, text('fresh')]).plan)).toEqual(['added:fresh applies taken'])
      const { plan, paths } = updated(document, [text('z'), { ...object('o', text('a'), text('b')), label: 'Box' }])
      expect(rowsOf(plan)).toEqual(['settings:o kept deletedHere'])
      expect(plan.isReady).toBe(true)
      expect(paths).toEqual(['z'])
   })

   it('come back with what was in them once chosen', () => {
      const theirs = [text('z'), { ...object('o', text('a'), text('b', 'renamed'), text('c')), label: 'Box' }]
      const { plan, paths } = updated(document, theirs, { 'settings:o': 'schema' })
      expect(rowsOf(plan)).toEqual(['added:c applies taken', 'renamed:b kept deletedHere taken', 'settings:o kept deletedHere taken'])
      expect(paths).toEqual(['z', 'o', 'o.a', 'o.renamed', 'o.c'])
      expect(updated(document, theirs, { 'settings:o': 'schema', 'renamed:b': 'mine' }).paths).toEqual(['z', 'o', 'o.a', 'o.c'])
   })

   it('say nothing when the schema drops them too', () => {
      expect(updated(document, [text('z')]).plan.rows).toEqual([])
   })
})

describe('fields the schema drops', () => {
   const color: DataField = text('c', 'c', { type: 'color' })
   const base = [text('a'), color, list('l', text('d'))]
   const start = following(base, { a: 1, c: '#112233', l: [{ d: 1 }] })
   const equals = (path: string) => visibility('showWhen', allOf(compare(path, 'present')))
   const uses: Record<string, { path: string; id: string; document: TypstDocument }> = {
      chip:       { path: 'a', id: 'a', document: printing(start, paragraph('p', { richText: chip('a') })) },
      repeat:     { path: 'l', id: 'l', document: printing(start, { kind: 'repeat', id: 'r', array: 'l', body: [] } as FlowNode) },
      visibility: { path: 'a', id: 'a', document: printing(start, paragraph('p', { rules: equals('a') })) },
      style:      { path: 'a', id: 'a', document: printing(start, paragraph('p', { rules: { styles: [styleRule(compare('a', 'present'), { bold: true })] } })) },
      filter: {
         path: 'l[].d', id: 'd',
         document: printing(start, { kind: 'block', id: 't', type: 'table', richHeaders: [[]], richRows: [[[]]], rowBindings: [{ row: 0, repeat: 'l', filter: equals('l[].d').visibility }] } as BlockNode),
      },
      cellFill:   { path: 'c', id: 'c', document: printing(start, { kind: 'grid', id: 'g', columns: [{ kind: 'auto' }], cells: [{ id: 'cell', body: [], from: { fill: 'c' } }] } as FlowNode) },
      accent:     { path: 'c', id: 'c', document: { ...start, styles: { base: 'plain', from: { accent: 'c' } } } },
   }

   for (const [name, { path, id, document }] of Object.entries(uses)) {
      it(`stay while read by a ${name}, as the document's own, and go once chosen`, () => {
         const drop = (fields: DataField[]): DataField[] => fields.filter(field => field.schemaFieldId !== id).map(field => (field.fields === undefined ? field : { ...field, fields: drop(field.fields) }))
         expect(usageKinds(document, path)).toHaveLength(1)
         const { plan, document: result } = updated(document, drop(base))
         const row = plan.rows.find(candidate => candidate.change.fieldId === id)!
         expect(row).toMatchObject({ verdict: 'kept', reason: 'stillUsed', answer: 'mine', samples: { kept: 1, cleared: 0, shortened: 0 } })
         expect(row.uses).toHaveLength(1)
         expect(plan.isReady).toBe(true)
         const kept = fieldAt(result.press!.fields, path)
         expect(kept).not.toBeNull()
         expect(kept).not.toHaveProperty('schemaFieldId')
         const gone = updated(document, drop(base), { [`removed:${id}`]: 'schema' })
         expect(fieldAt(gone.document.press!.fields, path)).toBeNull()
         expect(gone.samples).toEqual([{ a: 1, c: '#112233', l: [{ d: 1 }] }])
         expect(gone.plan.isReady).toBe(false)
      })
   }

   it('go when nothing reads them', () => {
      const { plan, paths } = updated(start, [color])
      expect(rowsOf(plan)).toEqual(['removed:a applies taken', 'removed:l applies taken', 'removed:d applies taken'])
      expect(paths).toEqual(['c'])
   })

   it('ask when the author changed them', () => {
      const document = updateField(start, 'a', { label: 'Mine' }).document
      expect(rowsOf(updated(document, base.slice(1)).plan)).toEqual(['removed:a question changedHere'])
   })

   it('stay while they hold a field of the author\'s, even once chosen', () => {
      const document = addField(following([object('o', text('a')), text('b')]), 'o', 1, { key: 'own', type: 'string' }).document
      for (const answers of [{}, { 'removed:o': 'schema' }] as UpdateAnswers[]) {
         const { plan, paths } = updated(document, [text('b')], answers)
         expect(rowsOf(plan)).toEqual(['removed:o kept holdsKept', 'removed:a applies taken'])
         expect(paths).toEqual(['o', 'o.own', 'b'])
         expect(plan.isReady).toBe(true)
      }
   })

   it('keep the object around one still read, and take it along once the object is chosen', () => {
      const document = printing(following([object('o', text('a'), text('x')), text('b')]), paragraph('p', { richText: chip('o.a') }))
      const kept = updated(document, [text('b')])
      expect(rowsOf(kept.plan)).toEqual(['removed:o kept stillUsed', 'removed:a kept stillUsed', 'removed:x applies taken'])
      expect(kept.paths).toEqual(['o', 'o.a', 'b'])
      expect(updated(document, [text('b')], { 'removed:o': 'schema' }).paths).toEqual(['b'])
      expect(updated(document, [text('b')], { 'removed:o': 'schema', 'removed:a': 'mine' }).paths).toEqual(['o', 'o.a', 'b'])
   })
})

// ###################
// # TYPES           #
// ###################

describe('types that change how fields are held', () => {
   it('keep a field that holds one the document still reads, or one of the author\'s', () => {
      const document = printing(following([object('o', text('a'))]), paragraph('p', { richText: chip('o.a') }))
      expect(rowsOf(updated(document, [text('o')]).plan)).toEqual(['retyped:o blocked stillUsed', 'removed:a kept stillUsed'])
      expect(updated(document, [text('o')], { 'removed:a': 'schema' }).paths).toEqual(['o'])
      const own = addField(following([object('o', text('a'))]), 'o', 0, { key: 'own', type: 'string' }).document
      expect(rowsOf(updated(own, [text('o')]).plan)).toEqual(['retyped:o blocked holdsKept', 'removed:a applies taken'])
   })

   it('turn an object into a list with its samples, and count the ones a type clears', () => {
      const document = following([object('o', text('a'))], { o: { a: 1 } })
      expect(updated(document, [list('o', text('a'))]).samples).toEqual([{ o: [{ a: 1 }] }])
      const read = printing(following([text('v')], { v: 'x' }, {}), paragraph('p', { richText: chip('v') }))
      const { plan, samples } = updated(read, [object('v', text('fresh'))])
      expect(plan.rows.find(row => row.change.kind === 'retyped')?.samples).toEqual({ kept: 0, cleared: 1, shortened: 0 })
      expect(samples).toEqual([{}, {}])
   })

   it('carry a recursive field through', () => {
      const sub: DataField = { key: 'sub', type: 'array', itemType: 'object', schemaFieldId: 'sub', recursive: true }
      const sample = { l: [{ a: 1, sub: [{ a: 2, sub: [{ a: 3 }] }] }] }
      const renamed = updated(following([list('l', text('a'), sub)], sample), [list('l', text('a', 'b'), { ...sub, key: 'children' })])
      expect(renamed.samples).toEqual([{ l: [{ b: 1, children: [{ b: 2, children: [{ b: 3 }] }] }] }])
      expect(updated(following([list('l', text('a'))]), [list('l', text('a'), sub)]).paths).toEqual(['l', 'l[].a', 'l[].sub'])
      expect(updated(following([list('l', text('a'), sub)]), [list('l', { ...list('sub', text('a')) })]).paths).toEqual(['l', 'l[].sub', 'l[].sub[].a'])
      expect(updated(following([list('l', list('sub', text('a')), text('b'))]), [list('l', sub, text('b'))]).paths).toEqual(['l', 'l[].sub', 'l[].b'])
      // The list around it became an object here: it can repeat nothing.
      const flat = updateField(following([list('l', text('a'))]), 'l', { type: 'object' }).document
      expect(rowsOf(updated(flat, [list('l', text('a'), sub)]).plan)).toEqual(['added:sub kept parentGone'])
   })
})

// #####################
// # WHAT GOES         #
// #####################

describe('an update that takes something away is never ready', () => {
   const nothing = { chip: 0, property: 0, repeat: 0, nested: 0, rule: 0 }
   const all = { kept: 0, cleared: 0, shortened: 0 }
   const invoice = buildFollowingFixture()
   const [, client, items, total] = invoice.press!.fields
   const inInvoice = (field: DataField, next: Partial<DataField>): DataField[] => {
      const { itemType: _itemType, fields: _fields, ...rest } = field
      return invoice.press!.fields.map(other => (other === field ? { ...rest, ...next } : other))
   }

   /** The one row of an update, what it says it takes, and whether the document lost exactly that. */
   function taken(document: TypstDocument, theirs: DataField[], rowKey: string, answers: UpdateAnswers = {}): { isReady: boolean; samples: UpdateRow['samples']; lost: Record<string, number>; result: TypstDocument } {
      const { plan, document: result } = updated(document, theirs, answers)
      const row = plan.rows.find(candidate => updateRowKey(candidate.change) === rowKey)!
      return { isReady: plan.isReady, samples: row.samples, lost: Object.fromEntries(Object.entries(row.lost).map(([kind, uses]) => [kind, uses.length])), result }
   }
   const chipsIn = (document: TypstDocument): number => fieldUsages(document, 'client').concat(fieldUsages(document, 'total'), fieldUsages(document, 'items')).filter(usage => usage.kind === 'chip').length

   it('a list made one object keeps the first item alone, and a row number and the repeat go', () => {
      const { result, ...said } = taken(invoice, inInvoice(items, { type: 'object', fields: items.fields }), 'retyped:id:items')
      expect(said).toEqual({ isReady: false, samples: { ...all, kept: 1, shortened: 1 }, lost: { ...nothing, chip: 1, repeat: 1 } })
      expect(JSON.parse(invoice.press!.samples[0].json).items.length).toBeGreaterThan(1)
      expect(JSON.parse(result.press!.samples[0].json).items).toEqual(JSON.parse(invoice.press!.samples[0].json).items[0])
   })

   it('a number made an object loses its values and its chip', () => {
      const { result, ...said } = taken(invoice, inInvoice(total, { type: 'object', fields: [] }), 'retyped:id:total')
      expect(said).toEqual({ isReady: false, samples: { ...all, cleared: 2 }, lost: { ...nothing, chip: 1 } })
      expect(chipsIn(result)).toBe(chipsIn(invoice) - 1)
   })

   it('chips go while the values stay: a number made a list of texts, an object made a list', () => {
      const texts = taken(invoice, inInvoice(total, { type: 'array', itemType: 'string' }), 'retyped:id:total')
      expect(texts).toMatchObject({ isReady: false, samples: { ...all, kept: 2 }, lost: { ...nothing, chip: 1 } })
      const wrapped = taken(invoice, inInvoice(client, { type: 'array', itemType: 'object', fields: client.fields }), 'retyped:id:client')
      expect(wrapped).toMatchObject({ isReady: false, samples: { ...all, kept: 2 } })
      expect(wrapped.lost.chip).toBe(chipsIn(invoice) - chipsIn(wrapped.result))
      expect(wrapped.lost.chip).toBeGreaterThan(0)
   })

   it('rules and properties that no longer read a new type', () => {
      const start = following([text('n', 'n', { type: 'number' }), text('c', 'c', { type: 'color' })], { n: 1, c: '#112233' })
      const ruled = printing(start, paragraph('p', { rules: visibility('showWhen', allOf(compare('n', 'greater', 3))) }))
      expect(taken(ruled, [text('n'), text('c', 'c', { type: 'color' })], 'retyped:n')).toMatchObject({ isReady: false, samples: { ...all, kept: 1 }, lost: { ...nothing, rule: 1 } })
      const present = printing(start, paragraph('p', { rules: visibility('showWhen', allOf(compare('n', 'present'))) }))
      expect(taken(present, [text('n'), text('c', 'c', { type: 'color' })], 'retyped:n')).toMatchObject({ isReady: true, samples: { ...all, kept: 1 }, lost: nothing })
      const accent: TypstDocument = { ...start, styles: { base: 'plain', from: { accent: 'c' } } }
      expect(taken(accent, [text('n', 'n', { type: 'number' }), text('c')], 'retyped:c')).toMatchObject({ isReady: false, lost: { ...nothing, property: 1 } })
   })

   it('a value moved out of a list, or into one with no items', () => {
      const out = taken(following([list('l', text('a'))], { l: [{ a: 1 }, { a: 2 }] }, { l: [{ a: 1 }] }), [list('l'), text('a')], 'moved:a')
      expect(out).toMatchObject({ isReady: false, samples: { kept: 1, cleared: 0, shortened: 1 }, lost: nothing })
      const into = taken(following([text('a'), list('l')], { a: 1, l: [] }, { a: 1, l: [{}, {}] }), [list('l', text('a'))], 'moved:a')
      expect(into).toMatchObject({ isReady: false, samples: { kept: 1, cleared: 1, shortened: 0 } })
      expect(into.result.press!.samples.map(sample => JSON.parse(sample.json))).toEqual([{ l: [] }, { l: [{ a: 1 }, { a: 1 }] }])
   })

   it('a dropped field once chosen, with the places that printed it', () => {
      const document = printing(following([text('a'), text('b')], { a: 1 }), paragraph('p', { richText: chip('a') }))
      expect(taken(document, [text('b')], 'removed:a', { 'removed:a': 'schema' })).toMatchObject({ isReady: false, samples: { ...all, kept: 1 }, lost: { ...nothing, chip: 1 } })
   })
})

// #####################
// # WHOLE DOCUMENT    #
// #####################

describe('the plan as a whole', () => {
   it('carries an invoice through several changes at once, its page with it', () => {
      const document = buildFollowingFixture()
      const theirs = structuredClone(document.press!.fields)
      const [invoice, client, items, total] = theirs
      client.key = 'customer'
      client.fields![0].key = 'fullName'
      items.fields!.push(text('vat', 'vat', { type: 'number', format: 'percent' }))
      invoice.fields!.push(total)
      const { plan, document: result } = updated(document, theirs.filter(field => field !== total))
      expect(plan.isReady).toBe(true)
      expect((result.flow[1] as BlockNode).richText?.map(run => run.field)).toEqual([undefined, 'customer.fullName', undefined, 'customer.city'])
      expect((result.flow[2] as BlockNode).richRows?.[1][2]).toEqual(chip('invoice.total'))
      expect(JSON.parse(result.press!.samples[0].json).customer.fullName).toBe('Domaine des Aubiers')
      expect(document).toEqual(buildFollowingFixture())
   })

   it('is empty for a document that follows another schema or none', () => {
      const document = buildFollowingFixture()
      const refused = { rows: [], isReady: false, result: null }
      expect(planUpdate(document, { ...versionOf([]), id: 'other' })).toEqual(refused)
      expect(planUpdate({ ...document, press: undefined }, versionOf([]))).toEqual(refused)
   })

   it('says nothing for a version with the same fields, and follows it', () => {
      const document = buildFollowingFixture()
      const { document: result } = updated(document, document.press!.fields)
      expect(result).toEqual({ ...document, press: { ...document.press, schema: linkTo(document.press!.fields, 2) } })
   })
})
