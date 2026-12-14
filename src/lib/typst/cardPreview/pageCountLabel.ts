// -- Lib Imports --
import { cardPreviewOf } from './cardPreview'

// -- Type Imports --
import type { BinderDocumentRecord } from '../../../types'
import type { T } from '../../i18n'

/** "3 pages" or "1 page" for a Typst record whose stored page is current; null for any other record, and for a
 *  Typst one with no count to trust (never "0 pages"). */
export function cardPageCountLabel(record: Pick<BinderDocumentRecord, 'kind' | 'updatedAt' | 'preview'>, t: Pick<T, 'binderPageOne' | 'binderPageMany'>): string | null {
   const facts = cardPreviewOf(record)
   if (facts === undefined) return null
   return `${facts.pageCount} ${facts.pageCount === 1 ? t.binderPageOne : t.binderPageMany}`
}
