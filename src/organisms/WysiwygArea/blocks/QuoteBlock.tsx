import { ContentEditable } from '../../../atoms/ContentEditable'
import { useLang } from '../../../contexts/LangContext'
import { isEmptyContent } from '../../../lib/inline'
import type { Block, InlineContent } from '../../../types'

interface QuoteBlockProps {
   block: Block
   patch: (partial: Partial<Block>) => void
   readOnly?: boolean
}

/**
 * The passage and its optional source line. An empty source line shows only while the quote has focus, so at
 * rest the quote is as tall as its export (the paginator measures the export) and a Tab from the passage still
 * reaches it; read-only draws it only when it has text. A cleared source is removed from the block, never stored
 * empty. The dash comes from CSS (`is-drawn`), so it is not part of the editable text.
 */
export function QuoteBlock({ block, patch, readOnly }: QuoteBlockProps) {
   const { t } = useLang()
   const source: InlineContent = block.richAttribution ?? []
   const hasSource = !isEmptyContent(source)

   return (
      <figure className="doc-quote">
         <ContentEditable
            tag="blockquote"
            content={block.richText ?? []}
            onCommit={richText => patch({ richText })}
            placeholder={t.clickToEdit}
            readOnly={readOnly}
         />
         {(!readOnly || hasSource) && (
            <figcaption className={hasSource ? 'doc-quote-source is-drawn' : 'doc-quote-source is-drawn is-empty'}>
               <ContentEditable
                  tag="span"
                  singleLine
                  content={source}
                  onCommit={richAttribution => patch({ richAttribution: isEmptyContent(richAttribution) ? undefined : richAttribution })}
                  placeholder={t.quoteSourcePlaceholder}
                  readOnly={readOnly}
               />
            </figcaption>
         )}
      </figure>
   )
}
