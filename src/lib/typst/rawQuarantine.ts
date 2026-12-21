/*
 * What the page says about a raw node held out of the compile as an error. Its stand-in is an empty stub of its
 * last good height, so the error lives in chrome: a label with the line and the words, Go to error, and for a page
 * break the action that moves it out of the source.
 */

// -- Utils Imports --
import { densityOf } from './model/density'
import { findNode } from './model/nodeIndex'
import { canReplaceRawPageBreak, rawPageBreakRefusal } from './model/rawOperations'
import { rawErrorSentence, rawPageEffectOf } from './rawPageEffects'

// -- Type Imports --
import type { TypstDiagnostic } from './compilePreview'
import type { NodeId, TypstDocument } from './model/types'
import type { T } from '../i18n'

// #########
// # TYPES #
// #########

/** The document the raw nodes are read from, and the words they are shown in. */
export interface RawQuarantineContext {
   document: TypstDocument
   t:        T
}

/** A quarantined raw node as its stub's label shows it. */
export interface RawStubView {
   /** "Raw Typst error - line 3". */
   title:        string
   /** The error in words: Typst's own, or the app's sentence for a page effect. */
   detail:       string
   /** The error is a refused page effect: the label is a card with its sentence, not a one-line bar. */
   isPageEffect: boolean
   /** A Page break block can take the refused call without changing the page. */
   canReplace:   boolean
   /** Focused density shows no code: the label names Pro as where the source is edited. */
   isFocused:    boolean
   /** The page the node's first piece is on; a piece on a later page reads as its continuation. */
   firstPage:    number
}

// ###########
// # HELPERS #
// ###########

/** Whether a Page break block can replace the refused call, offered where code is shown only. */
export function offersPageBreakReplace(context: RawQuarantineContext, nodeId: NodeId, diagnostic: TypstDiagnostic): boolean {
   return rawPageEffectOf(diagnostic.message) === 'pageBreak'
      && densityOf(context.document) !== 'focused'
      && canReplaceRawPageBreak(context.document, nodeId)
}

/** The sentence for a raw node's error message. A refused page break that only code on both sides of it keeps in
 *  place asks for that code to move out; Focused density shows no code, so it keeps the plain sentence. */
export function rawSentenceOf(context: RawQuarantineContext, nodeId: NodeId, message: string): string {
   const isBlockedByCode = rawPageEffectOf(message) === 'pageBreak'
      && densityOf(context.document) !== 'focused'
      && rawPageBreakRefusal(context.document, nodeId) === 'codeOnBothSides'
   return rawErrorSentence(message, context.t, isBlockedByCode)
}

/** The stub label of a raw node's first error, or null when the node is not a raw node of the document. */
export function rawStubViewOf(context: RawQuarantineContext, nodeId: NodeId, diagnostics: TypstDiagnostic[], firstPage: number): RawStubView | null {
   const node = findNode(context.document, nodeId)?.node
   if (node === undefined || node.kind !== 'raw') return null
   const { t } = context
   const first = diagnostics[0]
   const line = first?.blockLine ?? null
   const template = line === null ? t.typstQuarantineErrorTitleNoLine : t.typstQuarantineErrorTitle
   return {
      title:        template.replace('{type}', () => t.typstNodeRaw).replace('{line}', () => String(line)),
      detail:       first === undefined ? '' : rawSentenceOf(context, nodeId, first.message),
      isPageEffect: first !== undefined && rawPageEffectOf(first.message) !== null,
      canReplace:   first !== undefined && offersPageBreakReplace(context, nodeId, first),
      isFocused:    densityOf(context.document) === 'focused',
      firstPage,
   }
}
