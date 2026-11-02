/*
 * The Content fields of a quote: its text, then its single-line source. Each has a label row, and in a document
 * filled from data the Field and Rules buttons, so a chip can go in either. A slot's own source placeholder shows
 * while the source is empty, else the stock one.
 */

// -- Type Imports --
import type { BlockNode } from '../../lib/typst/model/types'

// -- Lib / Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useTypstNodeOperations } from '../../hooks/useTypstNodeOperations'

// -- Component Imports --
import { PANEL_INPUT_CLASS, PANEL_TEXT_CLASS } from '../../molecules/typstPanelClasses'
import { TypstContentField } from '../TypstContentField'

interface QuoteContentFieldsProps {
   leaf:            BlockNode
   textPlaceholder: string
   /** The text takes the focus once, its caret at the end. */
   focusText?:      boolean
}

export function QuoteContentFields({ leaf, textPlaceholder, focusText = false }: QuoteContentFieldsProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const operations = useTypstNodeOperations(leaf.id)
   if (operations === null) return null
   const sourcePlaceholder = leaf.slot?.sourcePlaceholder?.trim() ?? ''

   return (
      <>
         <TypstContentField
            key={`${leaf.id}:text`}
            nodeId={leaf.id}
            field={{ kind: 'richText' }}
            label={t.typstPanelQuoteText}
            content={leaf.richText ?? []}
            onCommit={richText => operations.patchText({ richText })}
            placeholder={textPlaceholder}
            className={PANEL_TEXT_CLASS}
            focusRequest={focusText}
            onFocusTaken={() => editing.focusContent(null)}
         />
         <TypstContentField
            key={`${leaf.id}:source`}
            nodeId={leaf.id}
            field={{ kind: 'attribution' }}
            label={t.typstPanelQuoteSource}
            content={leaf.richAttribution ?? []}
            onCommit={richAttribution => operations.patchText({ richAttribution }, { kind: 'attribution' })}
            placeholder={sourcePlaceholder === '' ? t.quoteSourcePlaceholder : sourcePlaceholder}
            singleLine
            className={PANEL_INPUT_CLASS}
         />
      </>
   )
}
