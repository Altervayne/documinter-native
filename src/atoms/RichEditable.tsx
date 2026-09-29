import { useEffect, useLayoutEffect, useRef, type ElementType, type RefObject } from 'react'
import {
   computeCursorPosition,
   domToInlineContent,
   inlineContentEquals,
   isEmptyContent,
   renderInlineContent,
} from '../lib/inline'
import { listenForFieldDrop, useFieldChips } from '../contexts/FieldChipContext'
import { useFieldChipEditing } from '../hooks/useFieldChipEditing'
import { FieldPickerMenu } from '../molecules/FieldPickerMenu'
import type { CursorPosition, InlineContent } from '../types'

interface RichEditableProps {
   tag?:            ElementType
   content:         InlineContent
   onCommit:        (content: InlineContent) => void
   onCursorChange?: (position: CursorPosition) => void
   spellCheck?:     boolean
   className?:      string
   style?:          React.CSSProperties
   onClick?:        React.MouseEventHandler<HTMLElement>
   /** Pressed on the read-only element, the click-to-focus hook a split paragraph fragment uses to
    *  reflow itself whole and place the caret. Only wired on the read-only path. */
   onMouseDown?:    React.MouseEventHandler<HTMLElement>
   /** Fired after the editable path commits on blur (whether or not the content changed), so a focused
    *  paragraph can clear its focus state and re-split. */
   onBlur?:         () => void
   /** Fired when the editable path gains focus, so a focused paragraph can be held whole and freeze the
    *  paged re-measure while it is edited. */
   onFocus?:        () => void
   onKeyDown?:      (event: React.KeyboardEvent<HTMLElement>) => void
   /** Prevents Enter entirely (single-line fields). */
   singleLine?:     boolean
   /** Shown as greyed italic hint when the field is empty and unfocused. */
   placeholder?:    string
   /** When true, renders a plain static element, no editing, no event handlers. */
   readOnly?:       boolean
   /** Receives the function opening the field picker at the caret (the Field button above a Content field). */
   fieldPickerRef?: RefObject<(() => void) | null>
}

/**
 * Rich inline-content editor over a contentEditable element. Accepts InlineContent, emits it on blur
 * only if changed. FormatToolbar targets this element via the data-rich="true" attribute, and
 * onCursorChange emits a typed CursorPosition derived from the Selection API. Under a Typst document it
 * also holds data chips: shown as pills, typed with "{", pasted as "{path}", dropped from the Data panel.
 */
export function RichEditable({
   tag: Tag = 'p',
   content,
   onCommit,
   onCursorChange,
   spellCheck = true,
   className,
   style,
   onClick,
   onMouseDown,
   onBlur,
   onFocus,
   onKeyDown,
   singleLine,
   placeholder,
   readOnly,
   fieldPickerRef,
}: RichEditableProps) {
   const ref             = useRef<HTMLElement>(null)
   const editing         = useRef(false)
   const snapshotOnFocus = useRef<InlineContent>([])
   const chips           = useFieldChips()
   const chipEditing     = useFieldChipEditing(ref, chips)
   const rendered        = renderInlineContent(content, chips?.chipView)

   // Repopulate on a readOnly toggle: React removes managed children when readOnly goes true -> false,
   // leaving the element blank.
   useLayoutEffect(() => {
      if (!ref.current) return
      ref.current.innerHTML = rendered
   }, [readOnly]) // eslint-disable-line react-hooks/exhaustive-deps

   // Sync from the prop only when not actively editing, to avoid clobbering mid-edit. A chip's tooltip follows
   // the active sample, so its rendering is part of what is compared.
   useEffect(() => {
      if (!ref.current || editing.current) return
      if (ref.current.innerHTML !== rendered) {
         ref.current.innerHTML = rendered
      }
   }, [rendered])

   useEffect(() => {
      if (fieldPickerRef !== undefined) fieldPickerRef.current = chipEditing.openAtCaret
   })

   // A field row released over this text from the Data panel.
   useEffect(() => {
      const element = ref.current
      if (element === null || readOnly) return
      return listenForFieldDrop(element, detail => {
         const dropped = chipEditing.handleFieldDrop(detail)
         // A drop into a text that is not being edited commits at once; one being edited commits on blur.
         if (dropped !== null && !editing.current && !inlineContentEquals(dropped, content)) onCommit(dropped)
      })
   }, [chipEditing, content, onCommit, readOnly])

   useEffect(() => {
      if (!onCursorChange || !ref.current) return
      const element = ref.current

      function handleSelectionChange() {
         if (!element) return
         const position = computeCursorPosition(element)
         if (position) onCursorChange!(position)
      }

      document.addEventListener('selectionchange', handleSelectionChange)
      return () => document.removeEventListener('selectionchange', handleSelectionChange)
   }, [onCursorChange])

   if (readOnly) {
      return (
         <Tag
            className={className}
            style={style}
            onMouseDown={onMouseDown}
            dangerouslySetInnerHTML={{ __html: rendered }}
         />
      )
   }

   return (
      <>
      <Tag
         ref={ref}
         className={className}
         style={style}
         contentEditable
         suppressContentEditableWarning
         spellCheck={spellCheck}
         data-rich="true"
         {...(placeholder && isEmptyContent(content) ? { 'data-placeholder': placeholder } : {})}
         onClick={onClick}
         onFocus={() => {
            editing.current = true
            snapshotOnFocus.current = ref.current ? domToInlineContent(ref.current) : []
            onFocus?.()
         }}
         onKeyDown={(event: React.KeyboardEvent<HTMLElement>) => {
            // An open field picker takes its keys before anything else.
            if (chipEditing.handleKeyDown(event)) return
            // The external handler runs first and can preventDefault to claim the key (e.g. list items).
            onKeyDown?.(event)
            if (event.defaultPrevented) return

            if (event.key === 'Enter') {
               if (singleLine) {
                  event.preventDefault()
               } else {
                  // No external handler or Shift+Enter: insert a <br>. execCommand is deprecated but is
                  // the only cross-browser way to do it without splitting the contenteditable element.
                  if (!onKeyDown || event.shiftKey) {
                     event.preventDefault()
                     document.execCommand('insertLineBreak')
                  } else {
                     event.preventDefault()
                  }
               }
            }
         }}
         onInput={chipEditing.handleInput}
         onKeyUp={chipEditing.handleInput}
         onMouseUp={chipEditing.handleInput}
         onPaste={(event: React.ClipboardEvent<HTMLElement>) => {
            if (chipEditing.handlePaste(event)) return
            // Plain text only, so no foreign HTML or styles get injected.
            event.preventDefault()
            const text = event.clipboardData.getData('text/plain')
            document.execCommand('insertText', false, text)
         }}
         onCopy={(event: React.ClipboardEvent<HTMLElement>) => chipEditing.handleCopy(event, false)}
         onCut={(event: React.ClipboardEvent<HTMLElement>) => chipEditing.handleCopy(event, true)}
         onBlur={(event: React.FocusEvent<HTMLElement>) => {
            chipEditing.handleBlur()
            editing.current = false
            const currentContent = domToInlineContent(event.currentTarget)
            if (!inlineContentEquals(currentContent, snapshotOnFocus.current)) onCommit(currentContent)
            // After any commit, so a focused paragraph re-splits from its just-committed text.
            onBlur?.()
         }}
      />
      {chipEditing.picker !== null && chips !== null && (
         <FieldPickerMenu
            model={chipEditing.picker.model}
            query={chipEditing.picker.query}
            activeIndex={chipEditing.picker.activeIndex}
            anchorRect={chipEditing.picker.anchorRect}
            valueOf={chips.valueOf}
            itemCount={chips.itemCount}
            onChoose={chipEditing.picker.onChoose}
            onChooseNew={chipEditing.picker.onChooseNew}
         />
      )}
      </>
   )
}
