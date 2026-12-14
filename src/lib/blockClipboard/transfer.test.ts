// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createInAppTransport, createSystemTransport } from '../clipboard/clipboardTransport'
import { installFakeClipboard, removeFakeClipboard } from '../clipboard/fakeClipboard'
import { fixtureSections } from './fixtures'
import { pasteProblem } from './messages'
import { pasteBlocks } from './paste'
import { buildBlocksPayload, serializeBlocksPayload } from './payload'
import { readBlocks, writeBlocks } from './transfer'
import type { FakeClipboard } from '../clipboard/fakeClipboard'
import type { DocumintBlocksPayload } from './payload'
import type { BlocksPasteResult } from './paste'

// Blocks across the clipboard: written with their Markdown, read back parsed and checked, every failure a status.

let fake: FakeClipboard

beforeEach(() => { fake = installFakeClipboard() })
afterEach(() => { removeFakeClipboard() })

function payloadOf(blockId: string): DocumintBlocksPayload {
   const payload = buildBlocksPayload(fixtureSections(), blockId)
   if (payload === null) throw new Error(`no block ${blockId}`)
   return payload
}

describe('writeBlocks and readBlocks', () => {
   it.each([['system', createSystemTransport], ['inApp', createInAppTransport]])('round trips a block through the %s transport', async (_kind, create) => {
      const transport = create()
      const payload = payloadOf('table-1')
      const write = await writeBlocks(transport, payload)
      expect(write).toEqual({ status: 'ok', size: serializeBlocksPayload(payload).length })
      const read = await readBlocks(transport)
      expect(read.status).toBe('ok')
      if (read.status === 'ok') expect(read.payload.blocks).toEqual(payload.blocks)
   })

   it('reads a Typst payload as foreign, and plain text as nothing', async () => {
      const transport = createSystemTransport()
      await transport.write('typst-nodes', '{}', 'text')
      expect(await readBlocks(transport)).toEqual({ status: 'foreignNodes' })
      fake.copyElsewhere('hello')
      expect(await readBlocks(transport)).toEqual({ status: 'nothing' })
   })

   it('says when the platform dropped the payload but kept the text', async () => {
      const transport = createSystemTransport()
      fake.textOnly = true
      await writeBlocks(transport, payloadOf('p-1'))
      expect(await readBlocks(transport)).toEqual({ status: 'formatLost' })
   })

   it('reads a payload it refuses as malformed or newer, never a partial one', async () => {
      const transport = createSystemTransport()
      await transport.write('documint-blocks', '{"format":"documinter.documint-blocks","version":9}', 'x')
      expect(await readBlocks(transport)).toEqual({ status: 'newer', version: 9 })
      await transport.write('documint-blocks', 'not json', 'x')
      expect(await readBlocks(transport)).toEqual({ status: 'malformed' })
   })

   it('turns a refused read or write into a status', async () => {
      const transport = createSystemTransport()
      fake.failWrite = true
      expect(await writeBlocks(transport, payloadOf('p-1'))).toEqual({ status: 'failed', reason: 'NotAllowedError' })
      fake.failRead = true
      expect(await readBlocks(transport)).toEqual({ status: 'failed', reason: 'NotAllowedError' })
   })
})

describe('messages', () => {
   it('names the problem of a read with nothing to paste, and none for a payload', async () => {
      const transport = createSystemTransport()
      fake.copyElsewhere('hello')
      const read = await readBlocks(transport)
      expect(pasteProblem(read)).toEqual({ kind: 'unreadable', read: { status: 'nothing' } })
      await writeBlocks(transport, payloadOf('p-1'))
      expect(pasteProblem(await readBlocks(transport))).toBeNull()
   })

   it('names a refusal with the images it left out', () => {
      const refused: BlocksPasteResult = { sections: [], pasted: [], refusal: 'nothingToPaste', skippedImages: 1, duplicateAnchors: 0, unlinkedCharts: 0, duplicateHandles: [], unlinkedHandles: [] }
      expect(pasteProblem(refused)).toEqual({ kind: 'refused', refusal: 'nothingToPaste', skippedImages: 1 })
   })

   it('lists the counts of a landed paste in order, the zero ones left out', () => {
      const sections = fixtureSections()
      const payload = { ...payloadOf('graph-1'), imagesVerified: true as const, skippedImages: 2 }
      const result = pasteBlocks([{ id: 't', title: '', collapsed: false, blocks: [{ ...sections[0].blocks[1] }] }], payload, { kind: 'sectionEnd', sectionId: 't' }, () => 'fresh')
      expect(pasteProblem(result)).toBeNull()
      expect([result.skippedImages, result.duplicateAnchors, result.unlinkedCharts]).toEqual([2, 0, 1])
   })
})
