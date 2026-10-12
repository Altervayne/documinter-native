// -- React Imports --
import { useEffect, useRef, useState } from 'react'

// -- Component Imports --
import { Button } from '../atoms/Button'
import { ModalFrame } from './ModalFrame'

interface PromptDialogProps {
   title:         string
   label:         string
   initialValue?: string
   placeholder?:  string
   confirmLabel:  string
   cancelLabel:   string
   onConfirm:     (value: string) => void
   onCancel:      () => void
}

/**
 * Single-line text-input modal (name / rename), in the shared modal frame like ConfirmDialog; the input
 * auto-focuses and selects its initial value, Enter confirms a non-empty trimmed value, Escape and
 * backdrop cancel, and Confirm is disabled while blank.
 */
export function PromptDialog({ title, label, initialValue = '', placeholder, confirmLabel, cancelLabel, onConfirm, onCancel }: PromptDialogProps) {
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
   function confirm() {
      if (trimmed) onConfirm(trimmed)
   }

   return (
      <ModalFrame
         onDismiss={onCancel}
         label={title}
         className="w-full max-w-sm"
         header={<div className="px-4 pt-4 pb-3 text-sm font-semibold text-text">{title}</div>}
         footer={
            <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-border">
               <Button size="sm" variant="ghost" onClick={onCancel}>{cancelLabel}</Button>
               <Button
                  size="sm"
                  variant="primary"
                  onClick={confirm}
                  disabled={!trimmed}
                  className="disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:brightness-100"
               >
                  {confirmLabel}
               </Button>
            </div>
         }
      >
         <div className="px-4 pb-3">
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
         </div>
      </ModalFrame>
   )
}
