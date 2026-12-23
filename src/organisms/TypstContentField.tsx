/*
 * The Block panel's Content field: a node's rich text, an app field rather than the page (it commits on blur and
 * the page recompiles). A node with several texts names each in a label row; on a document filled from data that
 * row also holds Field, which opens the field
 * picker at the caret (its title teaches the faster "{"), and Rules, enabled while a chip or some text is
 * selected: rules for "This field" or for "This text", which becomes a range of text. A click on a chip selects it
 * whole; a right-click on a selection offers the same rules. A range of text shows its tint, underline and, for a
 * visibility, its eye-off tab, dimmed where the active sample hides it.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { CSSProperties, MouseEvent } from 'react'

// -- Icon Imports --
import { Database, Paintbrush } from 'lucide-react'

// -- Context / Hook Imports --
import { useFieldChips } from '../contexts/FieldChipContext'
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useRuleActions } from '../hooks/useRuleActions'

// -- Lib Imports --
import { documentAccent, shownStyles } from '../lib/typst/styles/accent'
import { findNode } from '../lib/typst/model/nodeIndex'
import { enclosingArray } from '../lib/typst/model/pressScope'
import { fieldScopeKindAt } from '../lib/typst/press/fieldPicker'
import { textRangesOf } from '../lib/typst/model/textRanges'
import { activeOutcome } from '../lib/typst/rules/ruleStatus'
import { subjectSite } from '../lib/typst/rules/ruleSubject'
import { ruleSentence } from '../lib/typst/rules/ruleText'
import { richSelectionIn, selectChipElement } from '../lib/typst/rules/textSelection'
import { ruleMenuEntries } from '../lib/typst/rules/ruleMenuEntries'

// -- Component Imports --
import { RichEditable } from '../atoms/RichEditable'
import { ContextMenu } from '../molecules/ContextMenu'

// -- Type Imports --
import type { InlineContent } from '../types'
import type { RichSelection } from '../lib/typst/rules/textSelection'
import type { RuleSubject } from '../lib/typst/rules/ruleSubject'
import type { TextFieldRef } from '../lib/typst/model/textEdits'
import type { NodeId } from '../lib/typst/model/types'

// #########
// # TYPES #
// #########

interface TypstContentFieldProps {
   nodeId:      NodeId
   field:       TextFieldRef
   content:     InlineContent
   onCommit:    (content: InlineContent) => void
   placeholder: string
   className:   string
   singleLine?: boolean
   /** Names the field in a label row over it, shown even in a document without data. */
   label?:      string
   /** The field takes the focus once, its caret at the end (a Repeat's first copy, its array just chosen). */
   focusRequest?: boolean
   onFocusTaken?: () => void
}

// #############
// # CONSTANTS #
// #############

const MENU_TEXT_LENGTH = 28

const FIELD_BUTTON_CLASS = 'inline-flex cursor-pointer items-center gap-1 rounded border border-data/40 px-1.5 py-px text-[11px] font-medium leading-[15px] text-data transition-colors hover:bg-data/12 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-transparent'

// #############
// # COMPONENT #
// #############

export function TypstContentField({ nodeId, field, content, onCommit, placeholder, className, singleLine, label, focusRequest = false, onFocusTaken }: TypstContentFieldProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const chips = useFieldChips()
   const actions = useRuleActions()
   const openPicker = useRef<(() => void) | null>(null)
   const hostRef = useRef<HTMLDivElement>(null)
   const [selection, setSelection] = useState<RichSelection | null>(null)
   const [menu, setMenu] = useState<{ x: number; y: number; selection: RichSelection } | null>(null)
   const hasFields = chips?.hasFields === true

   const takeFocus = useEffectEvent(() => {
      const editable = hostRef.current?.querySelector<HTMLElement>('[data-rich="true"]')
      if (editable === null || editable === undefined) return
      editable.focus()
      const selection = window.getSelection()
      selection?.selectAllChildren(editable)
      selection?.collapseToEnd()
      onFocusTaken?.()
   })
   useEffect(() => {
      if (focusRequest) takeFocus()
   }, [focusRequest])

   // Rules follows what is selected in this field.
   useEffect(() => {
      if (!hasFields) return
      function track(): void {
         const editable = hostRef.current?.querySelector<HTMLElement>('[data-rich="true"]')
         const next = editable === null || editable === undefined ? null : richSelectionIn(editable)
         setSelection(current => (JSON.stringify(current) === JSON.stringify(next) ? current : next))
      }
      document.addEventListener('selectionchange', track)
      return () => document.removeEventListener('selectionchange', track)
   }, [hasFields])

   // A range of text carries its rules' look: the eye-off tab for a visibility, dimmed where the sample hides it.
   useEffect(() => {
      const editable = hostRef.current?.querySelector<HTMLElement>('[data-rich="true"]')
      if (editable === null || editable === undefined) return
      const node = findNode(editing.document, nodeId)?.node
      const fields = editing.document.press?.fields ?? []
      for (const element of editable.querySelectorAll<HTMLElement>('[data-range]')) {
         const range = node === undefined ? undefined : textRangesOf(node).find(entry => entry.id === element.dataset.range)
         const visibility = range?.rules.visibility
         element.toggleAttribute('data-range-visibility', visibility !== undefined)
         const site = visibility === undefined ? null : subjectSite(editing.document, { kind: 'target', target: { kind: 'range', nodeId, range: range?.id ?? '' } })
         const outcome = site === null || visibility === undefined ? null : activeOutcome(editing.document, site, visibility)
         element.toggleAttribute('data-range-hidden', outcome !== null && outcome.matches === 0)
         element.title = range === undefined ? '' : [range.rules.visibility, ...(range.rules.styles ?? [])]
            .filter(rule => rule !== undefined)
            .map(rule => ruleSentence(fields, rule, true, t))
            .join('\n')
      }
   })

   function subjectOf(selected: RichSelection): RuleSubject {
      if (selected.kind === 'chip') return { kind: 'target', target: { kind: 'chip', nodeId, field, offset: selected.offset } }
      if (selected.range !== null) return { kind: 'target', target: { kind: 'range', nodeId, range: selected.range } }
      return { kind: 'span', span: { nodeId, field, start: selected.start, end: selected.end } }
   }

   function headerOf(selected: RichSelection): string {
      if (selected.kind === 'chip') return t.typstRulesThisField.replace('{path}', () => selected.path)
      const text = selected.text.length > MENU_TEXT_LENGTH ? `${selected.text.slice(0, MENU_TEXT_LENGTH)}...` : selected.text
      return t.typstRulesThisText.replace('{text}', () => text)
   }

   function handleContextMenu(event: MouseEvent<HTMLDivElement>): void {
      if (!hasFields) return
      const editable = hostRef.current?.querySelector<HTMLElement>('[data-rich="true"]')
      const chip = (event.target as HTMLElement).closest<HTMLElement>('[data-field]')
      if (chip !== null && editable?.contains(chip) === true) selectChipElement(chip)
      const selected = editable === null || editable === undefined ? null : richSelectionIn(editable)
      if (selected === null) return
      event.preventDefault()
      setMenu({ x: event.clientX, y: event.clientY, selection: selected })
   }

   // A text of a repeat's template reads the items of its array: its chips and its picker take that scope.
   const fieldScope = enclosingArray(editing.document, nodeId) ?? undefined

   function handleClick(event: MouseEvent<HTMLDivElement>): void {
      const chip = (event.target as HTMLElement).closest<HTMLElement>('[data-field]')
      if (chip !== null && hostRef.current?.contains(chip) === true) selectChipElement(chip)
   }

   return (
      <div className="flex flex-col gap-1">
         {(hasFields || label !== undefined) && (
            <div className="flex items-center justify-between gap-2">
               <span data-field-label="" className="text-[11.5px] leading-4 font-medium text-muted">{label ?? t.typstCanvasContent}</span>
               {hasFields && (
                  <span className="flex gap-1">
                     <button
                        type="button"
                        title={t.typstFieldInsertTitle}
                        onMouseDown={event => event.preventDefault()}
                        onClick={() => openPicker.current?.()}
                        className={FIELD_BUTTON_CLASS}
                     >
                        <Database size={11} />{t.typstDataFieldButton}
                     </button>
                     <button
                        type="button"
                        disabled={selection === null}
                        title={selection === null ? t.typstRulesButtonDisabled : t.typstRulesButton}
                        onMouseDown={event => event.preventDefault()}
                        onClick={event => {
                           if (selection === null) return
                           const rect = event.currentTarget.getBoundingClientRect()
                           setMenu({ x: rect.left - 120, y: rect.bottom + 4, selection })
                        }}
                        className={FIELD_BUTTON_CLASS}
                     >
                        <Paintbrush size={11} />{t.typstRulesButton}
                     </button>
                  </span>
               )}
            </div>
         )}
         <div
            ref={hostRef}
            className="typst-content-field"
            style={{ '--doc-accent': documentAccent(shownStyles(editing.document.styles, editing.document.press)) } as CSSProperties}
            data-field-scope={fieldScope}
            data-field-scope-kind={fieldScope === undefined ? undefined : fieldScopeKindAt(editing.document, nodeId) ?? undefined}
            onContextMenu={handleContextMenu}
            onClick={handleClick}
         >
            <RichEditable
               content={content}
               onCommit={onCommit}
               placeholder={placeholder}
               singleLine={singleLine}
               spellCheck
               className={className}
               fieldPickerRef={openPicker}
            />
         </div>
         {menu !== null && (
            <ContextMenu
               position={{ x: menu.x, y: menu.y }}
               onClose={() => setMenu(null)}
               entries={ruleMenuEntries(t, subjectOf(menu.selection), new DOMRect(menu.x, menu.y, 0, 0), actions, headerOf(menu.selection))}
            />
         )}
      </div>
   )
}
