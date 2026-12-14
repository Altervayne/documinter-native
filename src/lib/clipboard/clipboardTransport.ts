/*
 * Where a copied payload lives. One small seam with two implementations, picked by CLIPBOARD_TRANSPORT below, so the
 * choice is one constant and nothing else changes:
 *
 *   system  the async Clipboard API holds the payload itself under a Web custom format, with the readable text next
 *           to it. The clipboard is the one source of truth; every paste is a fresh read of it.
 *   inApp   the fallback for a webview that will not hand the custom format back (or asks permission for it): the
 *           payload stays in memory and the clipboard only gets the stamped readable text. A paste reads that text
 *           and takes the held payload only while the text still equals the stamp, so a copy made in another program
 *           since is never answered with a stale payload.
 *
 * A failure of the browser's clipboard is thrown as it is; the caller says it in words.
 */

// #############
// # CONSTANTS #
// #############

/** What a payload holds: Typst nodes or Documint blocks. Each kind has its own custom format. */
export type ClipboardPayloadFormat = 'typst-nodes' | 'documint-blocks'

/** The Web custom format each kind of payload travels under (the `web ` prefix is the Clipboard API's own). */
export const CLIPBOARD_FORMATS: Record<ClipboardPayloadFormat, string> = {
   'typst-nodes':     'web application/x-documinter-typst-nodes+json',
   'documint-blocks': 'web application/x-documinter-documint-blocks+json',
}

const PAYLOAD_FORMATS = Object.keys(CLIPBOARD_FORMATS) as ClipboardPayloadFormat[]

export type ClipboardTransportKind = 'system' | 'inApp'

/** The whole switch: 'system' keeps the payload on the system clipboard, 'inApp' holds it in memory. */
export const CLIPBOARD_TRANSPORT: ClipboardTransportKind = 'system'

/** The text a copy leaves for other programs when the nodes have none (an image, a graph). */
export const EMPTY_COPY_TEXT = 'Documinter'

// #########
// # TYPES #
// #########

export type ClipboardRead =
   /** The payload text and the kind of payload it is. */
   | { status: 'payload'; format: ClipboardPayloadFormat; text: string }
   /** Something else is on the clipboard (text, an image). */
   | { status: 'other' }
   | { status: 'empty' }
   /** The clipboard still holds the text of this app's last copy but not the payload: the platform dropped the
    *  custom format. */
   | { status: 'formatLost' }

export interface ClipboardTransport {
   kind:  ClipboardTransportKind
   /** Puts the payload text on the clipboard under the format of its kind, with `plainText` as its readable form. */
   write: (format: ClipboardPayloadFormat, payloadText: string, plainText: string) => Promise<void>
   read:  () => Promise<ClipboardRead>
}

// ###########
// # HELPERS #
// ###########

/** The readable text of a copy as it is stamped and compared: never empty, line breaks as the page writes them. */
function stampOf(plainText: string): string {
   return normalizeBreaks(plainText === '' ? EMPTY_COPY_TEXT : plainText)
}

function normalizeBreaks(text: string): string {
   return text.replace(/\r\n/g, '\n')
}

function clipboardOrThrow(): Clipboard {
   if (typeof navigator === 'undefined' || navigator.clipboard === undefined) {
      throw Object.assign(new Error('The clipboard is not available here.'), { name: 'ClipboardUnavailable' })
   }
   return navigator.clipboard
}

/** One word for a failure, for a toast: the error's name, else its message. */
export function failureReason(failure: unknown): string {
   if (failure instanceof Error) return failure.name !== '' && failure.name !== 'Error' ? failure.name : failure.message
   return String(failure)
}

// ##########
// # SYSTEM #
// ##########

export function createSystemTransport(): ClipboardTransport {
   let lastStamp: string | null = null
   return {
      kind: 'system',
      async write(format, payloadText, plainText) {
         const clipboard = clipboardOrThrow()
         if (typeof ClipboardItem === 'undefined') {
            throw Object.assign(new Error('The clipboard cannot hold custom data here.'), { name: 'ClipboardUnavailable' })
         }
         const stamp = stampOf(plainText)
         const item = new ClipboardItem({
            [CLIPBOARD_FORMATS[format]]: new Blob([payloadText], { type: CLIPBOARD_FORMATS[format] }),
            'text/plain':       new Blob([stamp], { type: 'text/plain' }),
         })
         await clipboard.write([item])
         lastStamp = stamp
      },
      async read() {
         const items = await clipboardOrThrow().read()
         for (const item of items) {
            for (const format of PAYLOAD_FORMATS) {
               const type = CLIPBOARD_FORMATS[format]
               if (item.types.includes(type)) return { status: 'payload', format, text: await (await item.getType(type)).text() }
            }
         }
         if (items.length === 0) return { status: 'empty' }
         const textItem = items.find(item => item.types.includes('text/plain'))
         if (textItem === undefined) return { status: 'other' }
         const text = normalizeBreaks(await (await textItem.getType('text/plain')).text())
         return lastStamp !== null && text === lastStamp ? { status: 'formatLost' } : { status: 'other' }
      },
   }
}

// ##########
// # IN APP #
// ##########

export function createInAppTransport(): ClipboardTransport {
   let held: { format: ClipboardPayloadFormat; payloadText: string; stamp: string } | null = null
   return {
      kind: 'inApp',
      async write(format, payloadText, plainText) {
         const clipboard = clipboardOrThrow()
         const stamp = stampOf(plainText)
         await clipboard.writeText(stamp)
         held = { format, payloadText, stamp }
      },
      async read() {
         const text = normalizeBreaks(await clipboardOrThrow().readText())
         if (held !== null && text === held.stamp) return { status: 'payload', format: held.format, text: held.payloadText }
         return text === '' ? { status: 'empty' } : { status: 'other' }
      },
   }
}

// ##############
// # PUBLIC API #
// ##############

const TRANSPORTS: Record<ClipboardTransportKind, ClipboardTransport> = {
   system: createSystemTransport(),
   inApp:  createInAppTransport(),
}

/** The transport the app copies and pastes through. */
export const clipboardTransport: ClipboardTransport = TRANSPORTS[CLIPBOARD_TRANSPORT]
