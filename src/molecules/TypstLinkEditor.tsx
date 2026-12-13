/*
 * The link editor over text typed on the page: one address field with Apply, Remove link when the text is already
 * linked, and Cancel. It opens at the selection the format bar's Link or Ctrl+K picked, drawn into the page the
 * selection starts on, and takes the focus for its field until it closes. It lives in the caret store, so a caret move
 * closes it.
 */

// -- React Imports --
import { useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'

// -- Icon Imports --
import { CornerDownLeft, Link2Off } from 'lucide-react'

// -- Hook / Context Imports --
import { textCaretView, useTextCaretState, type EditedField, type LinkEditorState, type TextCaretStore } from '../hooks/useTypstTextEditing'
import { useLang } from '../contexts/LangContext'

// -- Component Imports --
import { Button } from '../atoms/Button'
import { TextInput } from '../atoms/TextInput'

// -- Type Imports --
import type { PageHostStore } from '../lib/typst/pageHosts'

// #########
// # TYPES #
// #########

interface TypstLinkEditorProps {
   store:     TextCaretStore
   field:     EditedField
   /** The drawn pages the editor can go on. */
   hosts:     PageHostStore
   onApply:   (input: string) => boolean
   onRemove:  () => void
   onCancel:  () => void
}

interface LinkFormProps {
   editor:   LinkEditorState
   onApply:  (input: string) => boolean
   onRemove: () => void
   onCancel: () => void
}

// ########
// # FORM #
// ########

// The address field restarts with each opening: the form mounts when the editor opens and goes when it closes.
function LinkForm({ editor, onApply, onRemove, onCancel }: LinkFormProps) {
   const { t } = useLang()
   const [input, setInput] = useState(editor.href ?? '')

   return (
      <div
         role="dialog"
         aria-label={t.formatLink}
         onKeyDown={event => {
            // Every key stays in the editor; Enter inside a composition is the input method's.
            if (!event.nativeEvent.isComposing) {
               if (event.key === 'Enter') onApply(input)
               else if (event.key === 'Escape') onCancel()
            }
            event.stopPropagation()
         }}
         className="flex w-72 flex-col gap-2 p-3"
      >
         <div className="font-mono text-[0.6rem] uppercase tracking-wider text-muted">{t.linkPanelUrl}</div>
         <TextInput
            type="url"
            autoFocus
            placeholder="https://"
            value={input}
            onFocus={event => event.target.select()}
            onChange={event => setInput(event.target.value)}
            className="w-full"
         />
         <div className="flex items-center justify-between">
            <Button variant="ghost" size="sm" onClick={onCancel}>{t.linkPanelCancel}</Button>
            <div className="flex items-center gap-1.5">
               {editor.href !== null && (
                  <Button variant="danger" size="sm" onClick={onRemove}>
                     <Link2Off size={12} />
                     {t.linkPanelRemove}
                  </Button>
               )}
               <Button variant="primary" size="sm" onClick={() => onApply(input)}>
                  <CornerDownLeft size={12} />
                  {t.linkPanelApply}
               </Button>
            </div>
         </div>
      </div>
   )
}

// #############
// # COMPONENT #
// #############

export function TypstLinkEditor({ store, field, hosts, onApply, onRemove, onCancel }: TypstLinkEditorProps) {
   const caretState = useTextCaretState(store)
   const pageHosts = useSyncExternalStore(hosts.subscribe, hosts.get, hosts.get)
   const editor = caretState?.linkEditor
   const view = textCaretView(field, caretState)
   const first = view.selection[0]
   const host = first === undefined ? undefined : pageHosts.get(first.page)
   if (editor === undefined || first === undefined || host === undefined) return null

   const onPage = view.selection.filter(rect => rect.page === first.page)
   const left = Math.min(...onPage.map(rect => rect.x))
   const right = Math.max(...onPage.map(rect => rect.x + rect.width))
   const { scale } = host

   return createPortal(
      <div
         data-typst-link-editor=""
         onPointerDown={event => event.stopPropagation()}
         onClick={event => event.stopPropagation()}
         onDoubleClick={event => event.stopPropagation()}
         className="absolute z-[31] -translate-x-1/2 -translate-y-full rounded-lg border border-border bg-raised shadow-xl"
         style={{ left: ((left + right) / 2) * scale, top: first.top * scale - 8 }}
      >
         <LinkForm editor={editor} onApply={onApply} onRemove={onRemove} onCancel={onCancel} />
      </div>,
      host.element,
   )
}
