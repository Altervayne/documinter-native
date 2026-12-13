/*
 * The Content section: what the node says. A text block's text where it is not typed on the page (a slot's
 * placeholder shows while it is empty, in a repeat's template a hint at the item's fields; it takes the focus when a
 * Repeat's array was just chosen), the title's single line where it is not typed on the page, a quote's text and
 * source, a callout's style and color, an image's picture with Replace and its caption, an image frame's picture (both
 * can read the picture from the data), a page number's style. A title has a look of its own and a document without data stores it as a plain
 * string, so a mark typed with a shortcut is dropped from it before it is stored.
 */

// -- Type Imports --
import type { InlineContent, InlineRun } from '../../types'
import type { BlockNode, FlowNode, NodeId, PageNumberNode } from '../../lib/typst/model/types'
import type { PageNumberStyle } from '../../lib/format'
import type { T } from '../../lib/i18n'

// -- Lib / Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useTypstNodeOperations } from '../../hooks/useTypstNodeOperations'
import { mergeRuns } from '../../lib/inline'
import { isImageFrame } from '../../lib/typst/model/placedOperations'
import { isSlotEligible } from '../../lib/typst/model/slotSetting'
import { templateHolderOf } from '../../lib/typst/press/repeatChrome'
import { canvasModeOf } from '../../lib/typst/templateMode'
import { isTypableNode } from '../../lib/typst/typableFields'

// -- Component Imports --
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'
import { PANEL_INPUT_CLASS, PANEL_TEXT_CLASS } from '../../molecules/typstPanelClasses'
import { TypstContentField } from '../TypstContentField'
import { CalloutColorField } from './CalloutColorField'
import { ImagePictureField } from './ImagePictureField'
import { QuoteContentFields } from './QuoteContentFields'

// #############
// # CONSTANTS #
// #############

const PAGE_NUMBER_STYLES: readonly PageNumberStyle[] = ['plain', 'page', 'slash', 'pageOf', 'dashes']

// ###########
// # HELPERS #
// ###########

/** The title's text, chips, chip rules and text ranges without marks. */
function titleText(content: InlineContent): InlineContent {
   return mergeRuns(content.map(run => {
      const kept: InlineRun = { text: run.text }
      if (run.field !== undefined) kept.field = run.field
      if (run.rules !== undefined) kept.rules = run.rules
      if (run.range !== undefined) kept.range = run.range
      return kept
   }))
}

function pageNumberStyleLabel(style: PageNumberStyle, t: T): string {
   switch (style) {
      case 'plain':  return t.pageNumberStylePlain
      case 'page':   return t.pageNumberStylePage
      case 'slash':  return t.pageNumberStyleSlash
      case 'pageOf': return t.pageNumberStylePageOf
      case 'dashes': return t.pageNumberStyleDashes
   }
}

/** A slot block's placeholder for its content field, null when it sets none. */
function slotPlaceholderOf(leaf: BlockNode): string | null {
   const placeholder = leaf.slot?.placeholder.trim() ?? ''
   return placeholder === '' ? null : placeholder
}

// #############
// # COMPONENT #
// #############

interface ContentFieldsProps {
   node:         FlowNode
   leaf:         BlockNode | null
   onOpenEditor: (nodeId: NodeId, anchor: HTMLElement) => void
}

export function ContentFields({ node, leaf, onOpenEditor }: ContentFieldsProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const operations = useTypstNodeOperations(node.id)
   const leafOperations = useTypstNodeOperations(leaf?.id ?? null)
   if (operations === null) return null

   if (node.kind === 'title') {
      // A title typed on the page is typed there alone.
      if (isTypableNode(editing.document, node.id, canvasModeOf(editing.templateMode))) return null
      return (
         <TypstContentField
            key={node.id}
            nodeId={node.id}
            field={{ kind: 'title' }}
            content={node.richText}
            onCommit={richText => operations.patchNode('title', { richText: titleText(richText) }, 'richText')}
            placeholder={t.typstCanvasContentPlaceholder}
            singleLine
            className={PANEL_INPUT_CLASS}
         />
      )
   }
   if (node.kind === 'pageNumber') return <PageNumberStyleField node={node} onChange={style => operations.patchNode('pageNumber', { style }, 'style')} />
   if (node.kind === 'placed' && isImageFrame(node) && node.body[0].kind === 'block') {
      return <ImagePictureField image={node.body[0]} onOpenEditor={onOpenEditor} canBind />
   }
   if (leaf === null || leafOperations === null) return null
   if (leaf.type === 'image') {
      return (
         <>
            <ImagePictureField image={leaf} onOpenEditor={onOpenEditor} canBind />
            <TypstInspectorField label={t.typstCanvasImageCaption}>
               <input
                  type="text"
                  value={leaf.caption ?? ''}
                  aria-label={t.typstCanvasImageCaption}
                  onChange={event => {
                     const next = event.target.value
                     leafOperations.patchLeaf({ caption: next === '' ? undefined : next }, 'caption')
                  }}
                  className={PANEL_INPUT_CLASS}
               />
            </TypstInspectorField>
         </>
      )
   }
   if (!isSlotEligible(leaf)) return null
   // Text typed on the page is typed there alone: a callout keeps only its color here.
   if (isTypableNode(editing.document, leaf.id, canvasModeOf(editing.templateMode))) {
      return leaf.type === 'callout' ? <CalloutColorField leaf={leaf} /> : null
   }
   // In a repeat's template the field says that "{" reaches the item's own fields.
   const placeholder = slotPlaceholderOf(leaf) ?? (templateHolderOf(editing.document, leaf.id) === null ? t.typstCanvasContentPlaceholder : t.typstTemplatePlaceholder)
   if (leaf.type === 'quote') {
      return <QuoteContentFields leaf={leaf} textPlaceholder={placeholder} focusText={editing.contentFocus === leaf.id} />
   }
   return (
      <>
         <TypstContentField
            key={leaf.id}
            nodeId={leaf.id}
            field={{ kind: 'richText' }}
            content={leaf.richText ?? []}
            onCommit={richText => leafOperations.patchText({ richText })}
            placeholder={placeholder}
            className={PANEL_TEXT_CLASS}
            focusRequest={editing.contentFocus === leaf.id}
            onFocusTaken={() => editing.focusContent(null)}
         />
         {leaf.type === 'callout' && <CalloutColorField leaf={leaf} />}
      </>
   )
}

// ##########
// # FIELDS #
// ##########

/** A page number's one field, how it reads, over the styles the app has everywhere. */
function PageNumberStyleField({ node, onChange }: { node: PageNumberNode; onChange: (style: PageNumberStyle) => void }) {
   const { t } = useLang()
   return (
      <TypstInspectorField label={t.formatPageNumberStyle}>
         <SegmentedIconToggle<PageNumberStyle>
            options={PAGE_NUMBER_STYLES.map(style => ({ value: style, label: pageNumberStyleLabel(style, t) }))}
            value={node.style}
            onChange={onChange}
            ariaLabel={t.formatPageNumberStyle}
         />
      </TypstInspectorField>
   )
}
