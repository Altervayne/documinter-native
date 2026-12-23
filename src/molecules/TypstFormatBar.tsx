/*
 * The format bar over a selection of text typed on the page: Bold and Italic, lit while all of the selected text has
 * them, Text color (its bar in the selection's color, lit while it has one), Link (lit over linked text), then Insert
 * field on a document with data. It shows over a selection of text only, never at a collapsed caret,
 * over a chip selected whole, or while the field picker is open. Drawn into the page the selection starts on, at that
 * page's scale, and a press on it keeps the focus in the page's text input.
 */

// -- React Imports --
import { useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'

// -- Icon Imports --
import { Bold, Braces, Italic, Link } from 'lucide-react'

// -- Hook / Context Imports --
import { liveFieldOf, resolvedCaretState, textCaretView, useTextCaretState, type EditedField, type TextCaretStore } from '../hooks/useTypstTextEditing'
import { useLang } from '../contexts/LangContext'

// -- Component Imports --
import { AccentChoice } from './AccentChoice'
import { ColorSwatchField } from './ColorSwatchField'
import { ToolbarButton } from './TypstFloatingToolbar'

// -- Utils Imports --
import { richTextOf } from '../lib/typst/model/textEdits'
import { findNode } from '../lib/typst/model/nodeIndex'
import { colorThroughout, hasMarkThroughout, isLinkableRange, linkInRange, type TextMark } from '../lib/typst/model/textMarks'
import { documentAccent, shownStyles, STYLE_SWATCHES, styleColorHex } from '../lib/typst/styles/accent'
import { resolvedBlock } from '../lib/typst/styles/resolve'
import { styleName } from '../lib/typst/styles/styleName'
import { boundTextColor } from '../lib/typst/press/boundValue'
import { shortcutText } from '../lib/shortcuts/shortcutText'

// -- Type Imports --
import type { CopyTrail } from '../lib/typst/copyRegions'
import type { PageHostStore } from '../lib/typst/pageHosts'
import type { StyleColor, TypstDocument } from '../lib/typst/model/types'
import type { T } from '../lib/i18n'

// #########
// # TYPES #
// #########

interface TypstFormatBarProps {
   store:        TextCaretStore
   field:        EditedField
   /** The drawn pages the bar can go on. */
   hosts:        PageHostStore
   /** The document has data fields: Insert field shows. */
   hasFields:    boolean
   onToggleMark: (mark: TextMark) => void
   /** Null takes the color off. */
   onColor:      (color: StyleColor | null) => void
   onLink:       () => void
   onInsertField: () => void
}

// #############
// # CONSTANTS #
// #############

/** How far above the selection's first line the bar's top sits, in CSS pixels. */
const BAR_OFFSET_PX = 44

// ###########
// # HELPERS #
// ###########

/** The color the text of a block prints in where its words set none, the data's in the copy typed in when it reads one,
 *  and the name of the style it comes from. */
function blockColorOf(document: TypstDocument, nodeId: string, copy: CopyTrail | null, t: T): { color: StyleColor; style: string } {
   const node = findNode(document, nodeId)?.node
   const own = node?.kind === 'block' || node?.kind === 'title' ? node : null
   const type = own?.kind === 'title' ? 'title' : own?.type ?? 'p'
   const fromData = own === null ? null : boundTextColor(document, own, copy)
   const resolved = resolvedBlock(document, type, own ?? {})
   return { color: fromData ?? resolved.color.value, style: styleName(t, resolved.styleId, document.styles) }
}

// #########
// # COLOR #
// #########

/** The bar's color button: a letter over a bar in the selection's color, opening the picker with the document's
 *  accent above it and the way back to the block's color under it. */
function ColorButton({ document, nodeId, copy, color, onColor }: {
   document: TypstDocument
   nodeId:   string
   copy:     CopyTrail | null
   color:    StyleColor | null
   onColor:  (color: StyleColor | null) => void
}) {
   const { t } = useLang()
   const block = blockColorOf(document, nodeId, copy, t)
   const styles = shownStyles(document.styles, document.press)
   const accent = documentAccent(styles)
   const label = t.typstTextColor
   return (
      <ColorSwatchField
         value={styleColorHex(styles, color ?? block.color)}
         title={label}
         ariaLabel={label}
         onChange={onColor}
         commitsOnRelease
         swatches={STYLE_SWATCHES}
         swatchesLabel={t.typstStyleSwatches}
         lead={close => <AccentChoice accent={accent} isOn={color === 'accent'} onPick={() => { close(); onColor('accent') }} />}
         onReset={color === null ? undefined : () => onColor(null)}
         resetLabel={color === null ? undefined : t.typstTextColorBack.replace('{style}', block.style)}
         trigger={isOpen => (
            <button
               type="button"
               data-format-color=""
               aria-label={label}
               title={label}
               aria-pressed={color !== null}
               className={`flex h-7 w-7 cursor-pointer flex-col items-center justify-center gap-px rounded-md border-0 transition-colors ${isOpen || color !== null ? 'bg-hover text-text' : 'bg-transparent text-muted hover:bg-hover hover:text-text'}`}
            >
               <svg width="13" height="11" viewBox="4 2 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m6 16 6-12 6 12" />
                  <path d="M8 12h8" />
               </svg>
               <span data-format-color-bar="" className="h-[3px] w-3.5 rounded-[1px]" style={{ background: color === null ? 'currentColor' : styleColorHex(styles, color) }} />
            </button>
         )}
      />
   )
}

// #############
// # COMPONENT #
// #############

export function TypstFormatBar({ store, field, hosts, hasFields, onToggleMark, onColor, onLink, onInsertField }: TypstFormatBarProps) {
   const { t } = useLang()
   const caretState = useTextCaretState(store)
   const pageHosts = useSyncExternalStore(hosts.subscribe, hosts.get, hosts.get)
   const view = textCaretView(field, caretState)
   const first = view.selection[0]
   const host = first === undefined ? undefined : pageHosts.get(first.page)
   // The title carries no marks, so it has the field picker alone.
   const hasMarks = field.target.field.kind !== 'title'
   if (first === undefined || host === undefined || view.isChip || caretState?.picker !== undefined || caretState?.linkEditor !== undefined || (!hasMarks && !hasFields)) return null

   const live = liveFieldOf(field, caretState)
   const { anchor, caret } = resolvedCaretState(live, caretState).selection
   const start = Math.min(anchor, caret.offset)
   const end = Math.max(anchor, caret.offset)
   const content = richTextOf(field.document, field.target.nodeId, field.target.field) ?? []
   const isOn = (mark: TextMark): boolean => hasMarkThroughout(content, start, end, mark)
   const onPage = view.selection.filter(rect => rect.page === first.page)
   const canLink = hasMarks && isLinkableRange(content, start, end)
   const left = Math.min(...onPage.map(rect => rect.x))
   const right = Math.max(...onPage.map(rect => rect.x + rect.width))
   const { scale } = host

   return createPortal(
      <div
         role="toolbar"
         data-typst-format-bar=""
         onPointerDown={event => event.stopPropagation()}
         // The page's text input keeps the focus, but for a press in the color picker's own field.
         onMouseDown={event => { if ((event.target as HTMLElement).closest('input') === null) event.preventDefault() }}
         onKeyDown={event => event.stopPropagation()}
         onClick={event => event.stopPropagation()}
         onDoubleClick={event => event.stopPropagation()}
         className="absolute z-[31] flex -translate-x-1/2 items-center gap-0.5 rounded-lg border border-border bg-raised px-1 py-1 shadow-xl"
         style={{ left: ((left + right) / 2) * scale, top: first.top * scale - BAR_OFFSET_PX }}
      >
         {hasMarks && (
            <>
               <ToolbarButton icon={<Bold size={14} />} label={t.formatBold} title={`${t.formatBold} (${shortcutText('bold', t)})`} active={isOn('bold')} onClick={() => onToggleMark('bold')} />
               <ToolbarButton icon={<Italic size={14} />} label={t.formatItalic} title={`${t.formatItalic} (${shortcutText('italic', t)})`} active={isOn('italic')} onClick={() => onToggleMark('italic')} />
               <ColorButton document={field.document} nodeId={field.target.nodeId} copy={field.target.copy} color={colorThroughout(content, start, end)} onColor={onColor} />
               {canLink && (
                  <ToolbarButton icon={<Link size={14} />} label={t.formatLink} title={`${t.formatLink} (${shortcutText('link', t)})`} active={linkInRange(content, start, end) !== null} onClick={onLink} />
               )}
            </>
         )}
         {hasFields && (
            <>
               {hasMarks && <span className="mx-0.5 h-4 w-px bg-border" />}
               <ToolbarButton icon={<Braces size={14} />} label={t.typstFieldInsertTitle} onClick={onInsertField} />
            </>
         )}
      </div>,
      host.element,
   )
}
