import { describe, it, expect } from 'vitest'

import {
   compileWithQuarantine, EMPTY_QUARANTINE_HISTORY, MAX_QUARANTINE_PASSES, nextHeightsPt, nextLastGoodNodes, regionHeightsPt,
   type QuarantineHistory, type QuarantinePanelWording,
} from './quarantineCompile'
import type { TypstDiagnostic, TypstPageDescriptor, TypstPreviewResult } from './compilePreview'
import type { QuarantinedNode } from './emitBlock'
import type { BlockNode, FlowNode, GridNode, RawNode } from './model/types'
import { flowDocument, leaf } from './emitTestDocuments'

// ###########
// # HELPERS #
// ###########

type Quarantine = ReadonlyMap<string, QuarantinedNode>

function page(hash: string): TypstPageDescriptor {
   return { hash, widthPt: 595.28, heightPt: 841.89 }
}

function okResult(overrides: Partial<TypstPreviewResult> = {}): TypstPreviewResult {
   return { ok: true, pages: [page('first')], errors: [], warnings: [], clickMap: [], ...overrides }
}

function blockError(blockId: string | null, message = `broken ${blockId ?? 'document'}`): TypstDiagnostic {
   return { message, severity: 'error', blockId, blockLine: blockId === null ? null : 1 }
}

function failedResult(diagnostics: TypstDiagnostic[]): TypstPreviewResult {
   return { ok: false, pages: [], errors: diagnostics.map(diagnostic => diagnostic.message), warnings: [], clickMap: [], diagnostics }
}

const wording: QuarantinePanelWording = {
   header:     (blockId, blockLine) => blockLine === null ? `${blockId} error` : `${blockId} error - line ${blockLine}`,
   hintPrefix: 'Hint: ',
   moreErrors: count => `+${count} more`,
}

/** Runs the loop against a scripted compiler that answers from the quarantine each pass was emitted with. The
 *  nodes in `rawIds` are raw nodes. */
async function run(
   respond: (quarantine: Quarantine, pass: number) => TypstPreviewResult,
   history: QuarantineHistory = EMPTY_QUARANTINE_HISTORY,
   rawIds:  ReadonlySet<string> = new Set(),
): Promise<{ result: TypstPreviewResult; passes: Quarantine[] }> {
   const passes: Quarantine[] = []
   const result = await compileWithQuarantine(
      quarantine => {
         passes.push(new Map(quarantine))
         return { main: `source-${passes.length}`, sideFiles: [], sourceMap: { nodes: [], leaves: [], owners: [] } }
      },
      async () => respond(passes[passes.length - 1], passes.length),
      history,
      wording,
      nodeId => rawIds.has(nodeId),
   )
   return { result, passes }
}

const brokenMath: BlockNode = leaf('math', 'math', { mathLang: 'typst', typstMath: 'x^(' })
const goodMath:   BlockNode = leaf('math', 'math', { mathLang: 'typst', typstMath: 'x^2' })
const goodRaw:    RawNode   = { kind: 'raw', id: 'raw', source: '#rect(width: 1cm)' }

// ########
// # LOOP #
// ########

describe('compileWithQuarantine', () => {
   it('returns a clean compile untouched after one pass', async () => {
      const clean = okResult()
      const { result, passes } = await run(() => clean)
      expect(result).toBe(clean)
      expect(passes).toHaveLength(1)
   })

   it('sums the bytes each pass sent and received, and leaves a single pass with its own', async () => {
      const transfer = { requestBytes: 100, responseBytes: 1000 }
      const { result } = await run(
         quarantine => quarantine.has('math') ? okResult({ transfer }) : { ...failedResult([blockError('math')]), transfer },
      )
      expect(result.transfer).toEqual({ requestBytes: 200, responseBytes: 2000 })
      const single = okResult({ transfer })
      expect((await run(() => single)).result).toBe(single)
   })

   it('shows a settled failing block as its error panel and reports it as an error', async () => {
      const { result, passes } = await run(
         quarantine => quarantine.has('math') ? okResult({ pages: [page('current')] }) : failedResult([blockError('math')]),
      )
      expect(passes[1].get('math')).toEqual({
         kind: 'errorPanel', header: 'math error - line 1', message: 'broken math', hints: [], hintPrefix: 'Hint: ', moreErrors: null,
      })
      expect(result.ok).toBe(true)
      expect(result.pages).toEqual([page('current')])
      expect(result.quarantined).toEqual([{ blockId: 'math', diagnostics: [blockError('math')], state: 'error' }])
   })

   it('carries the first error, its hints and a count of the others into the panel', async () => {
      const first:  TypstDiagnostic = { message: 'unknown variable: ab', severity: 'error', blockId: 'math', blockLine: 2, hints: ['try adding spaces: `a b`', 'or quote it'] }
      const second: TypstDiagnostic = { message: 'expected comma', severity: 'error', blockId: 'math', blockLine: 4 }
      const third:  TypstDiagnostic = { message: 'unclosed delimiter', severity: 'error', blockId: 'math', blockLine: null }
      const { passes } = await run(quarantine => quarantine.has('math') ? okResult() : failedResult([first, second, third]))
      expect(passes[1].get('math')).toEqual({
         kind:       'errorPanel',
         header:     'math error - line 2',
         message:    'unknown variable: ab',
         hints:      ['try adding spaces: `a b`', 'or quote it'],
         hintPrefix: 'Hint: ',
         moreErrors: '+2 more',
      })
   })

   it('falls back to a stub at the last height when the error panel fails too', async () => {
      const history: QuarantineHistory = { ...EMPTY_QUARANTINE_HISTORY, heightsPt: new Map([['math', 42]]) }
      const { result, passes } = await run(
         quarantine => quarantine.get('math')?.kind === 'stub' ? okResult() : failedResult([blockError('math')]),
         history,
      )
      expect(passes[2].get('math')).toEqual({ kind: 'stub', heightPt: 42 })
      expect(result.ok).toBe(true)
      expect(result.quarantined?.[0].state).toBe('error')
   })

   it('keeps the last good version of a block being typed, as pending', async () => {
      const history: QuarantineHistory = { lastGoodNodes: new Map([['math', goodMath]]), heightsPt: new Map(), isEditing: true }
      const { result, passes } = await run(
         quarantine => quarantine.has('math') ? okResult() : failedResult([blockError('math')]),
         history,
      )
      expect(passes[1].get('math')).toEqual({ kind: 'lastGood', node: goodMath })
      expect(result.quarantined?.[0].state).toBe('pending')
   })

   it('falls back to a stub when the last good version fails too, still pending', async () => {
      const history: QuarantineHistory = { lastGoodNodes: new Map([['math', brokenMath]]), heightsPt: new Map([['math', 20]]), isEditing: true }
      const { result, passes } = await run(
         quarantine => quarantine.get('math')?.kind === 'stub' ? okResult() : failedResult([blockError('math', `pass error`)]),
         history,
      )
      expect(passes.map(quarantine => quarantine.get('math')?.kind)).toEqual([undefined, 'lastGood', 'stub'])
      expect(result.quarantined).toEqual([{ blockId: 'math', diagnostics: [blockError('math', 'pass error')], state: 'pending' }])
   })

   it('stubs a block being typed that has no last good version', async () => {
      const history: QuarantineHistory = { ...EMPTY_QUARANTINE_HISTORY, isEditing: true }
      const { result, passes } = await run(quarantine => quarantine.has('math') ? okResult() : failedResult([blockError('math')]), history)
      expect(passes[1].get('math')).toEqual({ kind: 'stub', heightPt: undefined })
      expect(result.quarantined?.[0].state).toBe('pending')
   })

   it('ends on a document-level error as a plain failure', async () => {
      const failure = failedResult([blockError('math'), blockError(null)])
      const { result, passes } = await run(() => failure)
      expect(result).toBe(failure)
      expect(passes).toHaveLength(1)
   })

   it('keeps the quarantined errors in a later document-level failure', async () => {
      const { result } = await run(quarantine => quarantine.has('math')
         ? failedResult([blockError(null, 'invalid color')])
         : failedResult([blockError('math')]))
      expect(result.ok).toBe(false)
      expect(result.diagnostics?.map(diagnostic => diagnostic.blockId)).toEqual(['math', null])
      expect(result.errors).toEqual(['broken math', 'invalid color'])
   })

   it('gives up after the last pass', async () => {
      const { result, passes } = await run((_quarantine, pass) => failedResult([blockError(`block-${pass}`)]))
      expect(passes).toHaveLength(MAX_QUARANTINE_PASSES)
      expect(result.ok).toBe(false)
   })

   it('stops when a stubbed block keeps failing', async () => {
      const { result, passes } = await run(() => failedResult([blockError('math')]))
      expect(passes.map(quarantine => quarantine.get('math')?.kind)).toEqual([undefined, 'errorPanel', 'stub'])
      expect(result.ok).toBe(false)
   })

   it('sums the native timings across passes', async () => {
      const { result } = await run(quarantine => quarantine.has('math')
         ? okResult({ timings: { compileMs: 5, renderMs: 3 } })
         : { ...failedResult([blockError('math')]), timings: { compileMs: 2, renderMs: 0 } })
      expect(result.timings).toEqual({ compileMs: 7, renderMs: 3 })
   })

   it('sums the node boxes walk too when the compiler reports it', async () => {
      const { result } = await run(quarantine => quarantine.has('math')
         ? okResult({ timings: { compileMs: 5, renderMs: 3, regionsMs: 1 } })
         : { ...failedResult([blockError('math')]), timings: { compileMs: 2, renderMs: 0, regionsMs: 0 } })
      expect(result.timings).toEqual({ compileMs: 7, renderMs: 3, regionsMs: 1 })
   })
})

// ###########
// # HISTORY #
// ###########

describe('compileWithQuarantine on a raw node', () => {
   const raws = new Set(['raw'])
   const failsUntilHeld = (quarantine: Quarantine): TypstPreviewResult => quarantine.has('raw') ? okResult() : failedResult([blockError('raw')])

   it('stubs a settled raw node at its last good height, never as an error panel', async () => {
      const history: QuarantineHistory = { ...EMPTY_QUARANTINE_HISTORY, heightsPt: new Map([['raw', 64]]) }
      const { result, passes } = await run(failsUntilHeld, history, raws)
      expect(passes[1].get('raw')).toEqual({ kind: 'stub', heightPt: 64 })
      expect(passes).toHaveLength(2)
      expect(result.quarantined).toEqual([{ blockId: 'raw', diagnostics: [blockError('raw')], state: 'error' }])
   })

   it('stubs a settled raw node that never compiled at the default height', async () => {
      const { passes } = await run(failsUntilHeld, EMPTY_QUARANTINE_HISTORY, raws)
      expect(passes[1].get('raw')).toEqual({ kind: 'stub', heightPt: undefined })
   })

   it('keeps the last good render of a raw node being typed, as pending', async () => {
      const history: QuarantineHistory = { lastGoodNodes: new Map([['raw', goodRaw]]), heightsPt: new Map([['raw', 64]]), isEditing: true }
      const { result, passes } = await run(failsUntilHeld, history, raws)
      expect(passes[1].get('raw')).toEqual({ kind: 'lastGood', node: goodRaw })
      expect(result.quarantined?.[0].state).toBe('pending')
   })

   it('stubs a raw node being typed at its last good height when it has no last good render', async () => {
      const history: QuarantineHistory = { ...EMPTY_QUARANTINE_HISTORY, heightsPt: new Map([['raw', 64]]), isEditing: true }
      const { result, passes } = await run(failsUntilHeld, history, raws)
      expect(passes[1].get('raw')).toEqual({ kind: 'stub', heightPt: 64 })
      expect(result.quarantined?.[0].state).toBe('pending')
   })

   it('panels the other kinds beside a stubbed raw node', async () => {
      const history: QuarantineHistory = { ...EMPTY_QUARANTINE_HISTORY, heightsPt: new Map([['raw', 64], ['math', 20]]) }
      const { passes } = await run(
         quarantine => quarantine.has('raw') && quarantine.has('math') ? okResult() : failedResult([blockError('raw'), blockError('math')]),
         history,
         raws,
      )
      expect(passes[1].get('raw')).toEqual({ kind: 'stub', heightPt: 64 })
      expect(passes[1].get('math')?.kind).toBe('errorPanel')
   })
})

describe('nextHeightsPt', () => {
   const region = (id: string, height: number) => ({ id, page: 0, x: 0, y: 0, width: 400, height })

   it('keeps the last good height of a quarantined node across a compile that drew its stand-in', () => {
      const previous = new Map([['raw', 64], ['p', 14]])
      const next = nextHeightsPt(previous, [region('raw', 36), region('p', 28)], new Set(['raw']))
      expect(next).toEqual(new Map([['raw', 64], ['p', 28]]))
      const again = nextHeightsPt(next, [region('raw', 36), region('p', 28)], new Set(['raw']))
      expect(again.get('raw')).toBe(64)
   })

   it('gives a quarantined node that never rendered as itself no height', () => {
      expect(nextHeightsPt(new Map(), [region('raw', 36)], new Set(['raw'])).has('raw')).toBe(false)
   })

   it('takes the new height once the node compiles, and drops nodes no longer drawn', () => {
      const next = nextHeightsPt(new Map([['raw', 64], ['gone', 10]]), [region('raw', 80)], new Set())
      expect(next).toEqual(new Map([['raw', 80]]))
   })
})

describe('regionHeightsPt', () => {
   it('sums the pieces of a block split across pages', () => {
      const heights = regionHeightsPt([
         { id: 'a', page: 0, x: 0, y: 700, width: 400, height: 60 },
         { id: 'a', page: 1, x: 0, y: 0,   width: 400, height: 40 },
         { id: 'b', page: 1, x: 0, y: 50,  width: 400, height: 12 },
      ])
      expect(heights).toEqual(new Map([['a', 100], ['b', 12]]))
   })

   it('counts one copy of a block printed in every copy of a repeat, and a repeat as a whole', () => {
      const heights = regionHeightsPt([
         { id: 'cards', page: 0, x: 0, y: 100, width: 400, height: 90 },
         { id: 'cards', page: 0, x: 0, y: 100, width: 400, height: 40, copy: [0] },
         { id: 'cards', page: 0, x: 0, y: 150, width: 400, height: 40, copy: [1] },
         { id: 'name', page: 0, x: 0, y: 100, width: 400, height: 14, copy: [0] },
         { id: 'name', page: 0, x: 0, y: 150, width: 400, height: 14, copy: [1] },
      ])
      expect(heights).toEqual(new Map([['cards', 90], ['name', 14]]))
   })
})

describe('nextLastGoodNodes', () => {
   const paragraph = leaf('p', 'p', { richText: [{ text: 'Hi' }] })
   const grid = (child: FlowNode): GridNode => ({ kind: 'grid', id: 'box', columns: [{ kind: 'fr', value: 1 }], cells: [{ id: 'cell', body: [child] }] })
   const document = flowDocument([paragraph, grid(brokenMath)])

   it('records clean nodes and keeps the earlier version of a quarantined one and of its grid', () => {
      const earlierGrid = grid(goodMath)
      const previous = new Map<string, FlowNode>([['math', goodMath], ['box', earlierGrid], ['gone', paragraph]])
      const next = nextLastGoodNodes(previous, document, new Set(['math']))
      expect(next.get('p')).toBe(paragraph)
      expect(next.get('math')).toBe(goodMath)
      expect(next.get('box')).toBe(earlierGrid)
      expect(next.has('gone')).toBe(false)
   })

   it('records every node of a fully clean compile, master content included', () => {
      const withHeader = { ...document, masters: [{ ...document.masters[0], header: [leaf('head', 'p', { richText: [{ text: 'H' }] })] }] }
      const next = nextLastGoodNodes(new Map(), withHeader, new Set())
      expect([...next.keys()].sort()).toEqual(['box', 'head', 'math', 'p'])
   })
})
