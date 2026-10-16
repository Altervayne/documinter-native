// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CLIPBOARD_FORMAT, CLIPBOARD_TRANSPORT, EMPTY_COPY_TEXT, clipboardTransport, createInAppTransport, createSystemTransport, failureReason } from './clipboardTransport'
import { installFakeClipboard, removeFakeClipboard, textOfBlob } from './fakeClipboard'
import { buildNodesPayload } from './payload'
import { readNodes, writeNodes } from './transfer'
import { buildTypstFixture } from '../model/fixtures'
import type { ClipboardTransport } from './clipboardTransport'
import type { FakeClipboard } from './fakeClipboard'

// Both transports over a stand-in for the browser clipboard that holds typed entries the way a real one does.

let fake: FakeClipboard

beforeEach(() => { fake = installFakeClipboard() })

afterEach(removeFakeClipboard)

function copiedPayload() {
   const payload = buildNodesPayload(buildTypstFixture(), 'paragraph')
   if (payload === null) throw new Error('no node')
   return payload
}

const transports: [string, () => ClipboardTransport][] = [
   ['system', createSystemTransport],
   ['inApp', createInAppTransport],
]

describe('the active transport', () => {
   it('is the system clipboard', () => {
      expect(CLIPBOARD_TRANSPORT).toBe('system')
      expect(clipboardTransport.kind).toBe('system')
   })
})

describe.each(transports)('the %s transport', (_name, create) => {
   it('brings a copied payload back as the same payload', async () => {
      const transport = create()
      const payload = copiedPayload()
      expect((await writeNodes(transport, payload)).status).toBe('ok')
      const read = await readNodes(transport)
      expect(read.status).toBe('ok')
      if (read.status === 'ok') expect(read.payload.nodes).toEqual(payload.nodes)
   })

   it('reads an empty clipboard and a foreign copy as nothing to paste', async () => {
      const transport = create()
      expect((await readNodes(transport)).status).toBe('nothing')
      fake.copyElsewhere('some words from another program')
      expect((await readNodes(transport)).status).toBe('nothing')
   })

   it('never pastes a payload after another program copied something else', async () => {
      const transport = create()
      await writeNodes(transport, copiedPayload())
      fake.copyElsewhere('a word copied elsewhere')
      expect((await readNodes(transport)).status).toBe('nothing')
   })

   it('reports a refused write and a refused read with the browser reason', async () => {
      const transport = create()
      fake.failWrite = true
      expect(await writeNodes(transport, copiedPayload())).toEqual({ status: 'failed', reason: 'NotAllowedError' })
      fake.failWrite = false
      await writeNodes(transport, copiedPayload())
      fake.failRead = true
      expect(await readNodes(transport)).toEqual({ status: 'failed', reason: 'NotAllowedError' })
   })

   it('reports a missing clipboard as a failure, never a throw', async () => {
      const transport = create()
      Reflect.deleteProperty(globalThis.navigator, 'clipboard')
      expect((await writeNodes(transport, copiedPayload())).status).toBe('failed')
      expect((await readNodes(transport)).status).toBe('failed')
   })

   it('leaves readable text for other programs', async () => {
      const transport = create()
      await writeNodes(transport, copiedPayload())
      const item = fake.items.find(candidate => candidate.types.includes('text/plain'))
      expect(item).toBeDefined()
      expect((await textOfBlob(item!.entries['text/plain'])).length).toBeGreaterThan(0)
   })
})

describe('the system transport', () => {
   it('writes the payload under the custom format next to the text', async () => {
      await createSystemTransport().write('{"a":1}', 'Hello')
      expect(fake.items).toHaveLength(1)
      expect(fake.items[0].types).toEqual([CLIPBOARD_FORMAT, 'text/plain'])
      expect(await textOfBlob(fake.items[0].entries[CLIPBOARD_FORMAT])).toBe('{"a":1}')
   })

   it('says so when the platform kept the text of the copy but dropped the blocks', async () => {
      const transport = createSystemTransport()
      fake.textOnly = true
      await writeNodes(transport, copiedPayload())
      expect((await readNodes(transport)).status).toBe('formatLost')
   })

   it('stamps a copy with no text so the clipboard is never left empty', async () => {
      await createSystemTransport().write('{}', '')
      expect(await textOfBlob(fake.items[0].entries['text/plain'])).toBe(EMPTY_COPY_TEXT)
   })

   it('reads a payload copied by another instance of the app', async () => {
      await writeNodes(createSystemTransport(), copiedPayload())
      const read = await readNodes(createSystemTransport())
      expect(read.status).toBe('ok')
   })
})

describe('the in app transport', () => {
   it('puts only text on the system clipboard', async () => {
      await createInAppTransport().write('{"a":1}', 'Hello')
      expect(fake.items).toHaveLength(1)
      expect(fake.items[0].types).toEqual(['text/plain'])
   })

   it('compares line breaks the way the page writes them', async () => {
      const transport = createInAppTransport()
      await transport.write('{"a":1}', 'one\ntwo')
      fake.copyElsewhere('one\r\ntwo')
      expect(await transport.read()).toEqual({ status: 'payload', text: '{"a":1}' })
   })

   it('does not answer one instance with the store of another', async () => {
      await createInAppTransport().write('{"a":1}', 'Hello')
      expect((await createInAppTransport().read()).status).toBe('other')
   })
})

describe('failureReason', () => {
   it('names an error by its name, else by its message, else as text', () => {
      expect(failureReason(Object.assign(new Error('x'), { name: 'NotAllowedError' }))).toBe('NotAllowedError')
      expect(failureReason(new Error('plain'))).toBe('plain')
      expect(failureReason('odd')).toBe('odd')
   })
})
