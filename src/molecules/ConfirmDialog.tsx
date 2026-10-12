import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { Button } from '../atoms/Button'
import { ModalFrame } from './ModalFrame'

interface ConfirmDialogProps {
   title:        string
   message:      ReactNode
   confirmLabel: string
   cancelLabel:  string
   onConfirm:    () => void
   onCancel:     () => void
   /** Render the confirm action in the danger style. */
   danger?:      boolean
}

/** Generic confirmation modal. Backdrop click and Escape cancel. */
export function ConfirmDialog({ title, message, confirmLabel, cancelLabel, onConfirm, onCancel, danger }: ConfirmDialogProps) {
   useEffect(() => {
      function onKeyDown(event: KeyboardEvent) {
         if (event.key === 'Escape') onCancel()
      }
      document.addEventListener('keydown', onKeyDown)
      return () => document.removeEventListener('keydown', onKeyDown)
   }, [onCancel])

   return (
      <ModalFrame
         onDismiss={onCancel}
         label={title}
         className="w-full max-w-sm"
         header={<div className="px-4 pt-4 pb-1.5 text-sm font-semibold text-text">{title}</div>}
         footer={
            <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-border">
               <Button size="sm" variant="ghost" onClick={onCancel}>{cancelLabel}</Button>
               <Button size="sm" variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>{confirmLabel}</Button>
            </div>
         }
      >
         <div className="px-4 pb-3 text-sm text-muted leading-relaxed">{message}</div>
      </ModalFrame>
   )
}
