// -- React Imports --
import { useEffect, useRef, useState } from 'react'

// -- Component Imports --
import { Button } from '../atoms/Button'
import { ModalFrame } from './ModalFrame'
import { ModalHeader } from './ModalHeader'

interface PromptDialogProps {
   title:         string
   label:         string
   initialValue?: string
   placeholder?:  string
   confirmLabel:  string
   cancelLabel:   string
   /** Why a value cannot be taken, said under the field; null when it can. */
   problemOf?:    (value: string) => string | null
   onConfirm:     (value: string) => void
   onCancel:      () => void
}

/**
 * Single-line text-input modal (name / rename), in the shared modal frame like ConfirmDialog; the input
 * auto-focuses and selects its initial value, Enter confirms a non-empty trimmed value, Escape and
 * backdrop cancel, and Confirm is disabled while blank.
 */
export function PromptDialog({ title, label, initialValue = '', placeholder, confirmLabel, cancelLabel, problemOf, onConfirm, onCancel }: PromptDialogProps) {
   const [value, setValue] = useState(initialValue)
   const inputRef = useRef<HTMLInputElement>(null)

   useEffect(() => {
      inputRef.current?.focus()
      inputRef.current?.select()
   }, [])

   useEffect(() => {
      function handleKeyDown(event: KeyboardEvent) {
         if (event.key === 'Escape') onCancel()
      }
      document.addEventListener('keydown', handleKeyDown)
      return () => document.removeEventListener('keydown', handleKeyDown)
   }, [onCancel])

   const trimmed = value.trim()
   const problem = trimmed === '' ? null : problemOf?.(trimmed) ?? null
   const canConfirm = trimmed !== '' && problem === null
   function confirm() {
      if (canConfirm) onConfirm(trimmed)
   }

   return (
      <ModalFrame
         onDismiss={onCancel}
         label={title}
         className="w-full max-w-sm"
         header={<ModalHeader title={title} />}
         footer={
            <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-border">
               <Button size="sm" variant="ghost" onClick={onCancel}>{cancelLabel}</Button>
               <Button
                  size="sm"
                  variant="primary"
                  onClick={confirm}
                  disabled={!canConfirm}
                  className="disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:brightness-100"
               >
                  {confirmLabel}
               </Button>
            </div>
         }
      >
         <div className="px-4 py-3">
            <label className="block text-xs text-muted mb-1">{label}</label>
            <input
               ref={inputRef}
               type="text"
               value={value}
               placeholder={placeholder}
               onChange={event => setValue(event.target.value)}
               onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); confirm() } }}
               className="w-full rounded border border-border bg-control px-3 py-1.5 text-sm text-text outline-none focus:border-accent-fill transition-colors"
            />
            {problem !== null && <p role="alert" className="mt-1.5 text-xs text-yellow">{problem}</p>}
         </div>
      </ModalFrame>
   )
}
