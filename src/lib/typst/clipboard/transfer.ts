/*
 * Copy and paste across the clipboard transport, up to the point where the document is touched: a payload goes out as
 * its envelope text with its readable form, and a payload comes in read, parsed by the strict reader and with every
 * image hashed again. All of it happens before a paste resolves where it lands, so the place is never held across a
 * wait the author did not see. Nothing here throws: a failure is a status the caller says in words.
 */

// -- Utils Imports --
import { failureReason } from '../../clipboard/clipboardTransport'
import { nodesPlainText, parseNodesText, serializeNodesPayload, verifyPayloadAssets } from './payload'

// -- Type Imports --
import type { TypstNodesPayload } from '../model/nodesPayload'
import type { ClipboardTransport } from '../../clipboard/clipboardTransport'
import type { VerifiedNodesPayload } from './payload'

// #########
// # TYPES #
// #########

export type NodesWrite = { status: 'ok'; size: number } | { status: 'failed'; reason: string }

export type NodesRead =
   | { status: 'ok'; payload: VerifiedNodesPayload; size: number }
   /** The clipboard holds no payload of ours. */
   | { status: 'nothing' }
   /** The clipboard kept the text of this app's last copy but not the payload. */
   | { status: 'formatLost' }
   /** The clipboard holds Documint blocks, which a Typst document does not take. */
   | { status: 'foreignBlocks' }
   | { status: 'newer'; version: number }
   | { status: 'malformed' }
   | { status: 'tooLarge' }
   /** The clipboard refused the read (a permission, no clipboard at all). */
   | { status: 'failed'; reason: string }

// ##############
// # PUBLIC API #
// ##############

export async function writeNodes(transport: ClipboardTransport, payload: TypstNodesPayload): Promise<NodesWrite> {
   try {
      const text = serializeNodesPayload(payload)
      await transport.write('typst-nodes', text, nodesPlainText(payload.nodes))
      return { status: 'ok', size: text.length }
   } catch (failure) {
      return { status: 'failed', reason: failureReason(failure) }
   }
}

/** A fresh read of the clipboard as a payload ready to paste. */
export async function readNodes(transport: ClipboardTransport): Promise<NodesRead> {
   try {
      const read = await transport.read()
      if (read.status === 'formatLost') return { status: 'formatLost' }
      if (read.status !== 'payload') return { status: 'nothing' }
      if (read.format === 'documint-blocks') return { status: 'foreignBlocks' }
      const parsed = parseNodesText(read.text)
      switch (parsed.status) {
         case 'ok':        return { status: 'ok', payload: await verifyPayloadAssets(parsed.payload), size: read.text.length }
         case 'newer':     return { status: 'newer', version: parsed.version }
         case 'tooLarge':  return { status: 'tooLarge' }
         case 'malformed': return { status: 'malformed' }
      }
   } catch (failure) {
      return { status: 'failed', reason: failureReason(failure) }
   }
}
