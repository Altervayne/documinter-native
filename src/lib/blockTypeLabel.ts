// -- Type Imports --
import type { BlockType } from '../types'
import type { T } from './i18n'

/** Localized display name for a block type, reusing the block-menu labels. */
export function blockTypeLabel(type: BlockType, t: T): string {
   switch (type) {
      case 'p':         return t.blockParagraph
      case 'h2':        return t.blockH2
      case 'h3':        return t.blockH3
      case 'h4':        return t.blockH4
      case 'callout':   return t.blockCallout
      case 'quote':     return t.blockQuote
      case 'code':      return t.blockCode
      case 'math':      return t.blockMath
      case 'graph':     return t.blockGraph
      case 'diagram':   return t.blockDiagram
      case 'image':     return t.blockImage
      case 'list':      return t.blockList
      case 'checklist': return t.blockChecklist
      case 'table':     return t.blockTable
      case 'container': return t.blockContainer
      case 'hr':        return t.blockHr
   }
}
