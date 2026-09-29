/*
 * The document of the band overflow pass test: one page for each of three page templates, each band holding one
 * block as a template writer leaves it. `plain` (20 mm margins) holds an Image card with no file chosen in its
 * header and a Graph card in its footer; `photo` (20 mm margins) holds an image far taller than its header's room
 * and a wide strip that fits its footer; `tight` (8 mm top and bottom margins) holds an empty equation in its
 * header and a Diagram card in its footer. Ids are fixed, so the checked-in bundle and the native click map name
 * the same nodes. Test support only.
 */

// -- Utils Imports --
import { newCatalogNode } from '../catalogInsertion'
import { flowDocument, imageLeaf, leaf, testMaster } from '../emitTestDocuments'
import { solidPngDataUrl } from '../model/fixtures'
import { translations, type T } from '../../i18n'

// -- Type Imports --
import type { CatalogBlockKind } from '../blockKinds'
import type { FlowNode, NodeId, TypstDocument } from '../model/types'

const t = translations.en as T

/** The ids of every block a band of the document holds, the ones the native suite holds inside the page. */
export const BAND_NODE_IDS: readonly NodeId[] = [
   'plain-header-image', 'plain-footer-graph', 'photo-header-image', 'photo-footer-image', 'tight-header-math', 'tight-footer-diagram',
]

function card(kind: CatalogBlockKind, id: NodeId): FlowNode {
   return newCatalogNode(kind, t, () => id)
}

function pageBreak(id: NodeId, master: NodeId): FlowNode {
   return { kind: 'break', id, break: 'page', master }
}

export async function bandOverflowDocument(): Promise<TypstDocument> {
   const tall = await solidPngDataUrl(40, 160)
   const strip = await solidPngDataUrl(400, 20)
   const tightMargins = { top: 8, right: 20, bottom: 8, left: 20 }
   return flowDocument([
      leaf('plain-text', 'p', { richText: [{ text: 'A page of the plain template.' }] }),
      pageBreak('to-photo', 'photo'),
      leaf('photo-text', 'p', { richText: [{ text: 'A page of the photo template.' }] }),
      pageBreak('to-tight', 'tight'),
      leaf('tight-text', 'p', { richText: [{ text: 'A page of the tight template.' }] }),
   ], {
      masters: [
         testMaster({ id: 'plain', name: 'Plain', header: [card('image', 'plain-header-image')], footer: [card('graph', 'plain-footer-graph')] }),
         testMaster({ id: 'photo', name: 'Photo', header: [imageLeaf('photo-header-image', tall)], footer: [imageLeaf('photo-footer-image', strip)] }),
         testMaster({ id: 'tight', name: 'Tight', margins: tightMargins, header: [card('math', 'tight-header-math')], footer: [card('diagram', 'tight-footer-diagram')] }),
      ],
   })
}
