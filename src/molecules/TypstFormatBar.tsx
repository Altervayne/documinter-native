/*
 * The format bar over a selection of text typed on the page: Bold and Italic, lit while all of the selected text has
 * them, Link (lit over linked text), then Insert field on a document with data. It shows over a selection of text only, never at a collapsed caret,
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
import { ToolbarButton } from './TypstFloatingToolbar'

// -- Utils Imports --
import { richTextOf } from '../lib/typst/model/textEdits'
import { hasMarkThroughout, isLinkableRange, linkInRange, type TextMark } from '../lib/typst/model/textMarks'
import { shortcutText } from '../lib/shortcuts/shortcutText'

// -- Type Imports --
import type { PageHostStore } from '../lib/typst/pageHosts'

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
   onLink:       () => void
   onInsertField: () => void
}

// #############
// # CONSTANTS #
// #############

/** How far above the selection's first line the bar's top sits, in CSS pixels. */
const BAR_OFFSET_PX = 44

// #############
// # COMPONENT #
// #############

export function TypstFormatBar({ store, field, hosts, hasFields, onToggleMark, onLink, onInsertField }: TypstFormatBarProps) {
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
         onMouseDown={event => event.preventDefault()}
         onClick={event => event.stopPropagation()}
         onDoubleClick={event => event.stopPropagation()}
         className="absolute z-[31] flex -translate-x-1/2 items-center gap-0.5 rounded-lg border border-border bg-raised px-1 py-1 shadow-xl"
         style={{ left: ((left + right) / 2) * scale, top: first.top * scale - BAR_OFFSET_PX }}
      >
         {hasMarks && (
            <>
               <ToolbarButton icon={<Bold size={14} />} label={t.formatBold} title={`${t.formatBold} (${shortcutText('bold', t)})`} active={isOn('bold')} onClick={() => onToggleMark('bold')} />
               <ToolbarButton icon={<Italic size={14} />} label={t.formatItalic} title={`${t.formatItalic} (${shortcutText('italic', t)})`} active={isOn('italic')} onClick={() => onToggleMark('italic')} />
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
