/*
 * Copy and paste of Documint blocks across the clipboard transport, up to the point where the document is touched: a
 * payload goes out as its envelope text with its Markdown, and a payload comes in read, parsed by the strict reader
 * and with every image checked. All of it happens before a paste resolves where it lands. Nothing here throws: a
 * failure is a status the caller says in words.
 */

// -- Utils Imports --
import { failureReason } from '../clipboard/clipboardTransport'
import { parseBlocksText } from './parse'
import { serializeBlocksPayload } from './payload'
import { blocksPlainText } from './plainText'
import { verifyImages } from './verifyImages'

// -- Type Imports --
import type { ClipboardTransport } from '../clipboard/clipboardTransport'
import type { DocumintBlocksPayload } from './payload'
import type { VerifiedBlocksPayload } from './verifyImages'

// #########
// # TYPES #
// #########

export type BlocksWrite = { status: 'ok'; size: number } | { status: 'failed'; reason: string }

export type BlocksRead =
   | { status: 'ok'; payload: VerifiedBlocksPayload; size: number }
   /** The clipboard holds no payload of ours. */
   | { status: 'nothing' }
   /** The clipboard kept the text of this app's last copy but not the payload. */
   | { status: 'formatLost' }
   /** The clipboard holds Typst nodes, which a Documint document does not take. */
   | { status: 'foreignNodes' }
   | { status: 'newer'; version: number }
   | { status: 'malformed' }
   | { status: 'tooLarge' }
   /** The clipboard refused the read (a permission, no clipboard at all). */
   | { status: 'failed'; reason: string }

// ##############
// # PUBLIC API #
// ##############

export async function writeBlocks(transport: ClipboardTransport, payload: DocumintBlocksPayload): Promise<BlocksWrite> {
   try {
      const text = serializeBlocksPayload(payload)
      await transport.write('documint-blocks', text, blocksPlainText(payload.blocks))
      return { status: 'ok', size: text.length }
   } catch (failure) {
      return { status: 'failed', reason: failureReason(failure) }
   }
}

/** A fresh read of the clipboard as a payload ready to paste. */
export async function readBlocks(transport: ClipboardTransport): Promise<BlocksRead> {
   try {
      const read = await transport.read()
      if (read.status === 'formatLost') return { status: 'formatLost' }
      if (read.status !== 'payload') return { status: 'nothing' }
      if (read.format === 'typst-nodes') return { status: 'foreignNodes' }
      const parsed = parseBlocksText(read.text)
      switch (parsed.status) {
         case 'ok':        return { status: 'ok', payload: verifyImages(parsed.payload), size: read.text.length }
         case 'newer':     return { status: 'newer', version: parsed.version }
         case 'tooLarge':  return { status: 'tooLarge' }
         case 'malformed': return { status: 'malformed' }
      }
   } catch (failure) {
      return { status: 'failed', reason: failureReason(failure) }
   }
}
