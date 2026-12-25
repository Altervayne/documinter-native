// -- React Imports --
import type { KeyboardEvent, ReactNode } from 'react'

// -- Component Imports --
import { ModalFrame } from '../../molecules/ModalFrame'
import { ModalHeader } from '../../molecules/ModalHeader'

interface PickerFrameProps {
   title:       string
   subtitle:    string
   className:   string
   footer:      ReactNode
   /** False: the content shares the height and scrolls inside itself. */
   scrollBody?: boolean
   bodyClassName?: string
   children:    ReactNode
   onClose:     () => void
   /** Escape, when it does not close at once. */
   onEscape?:   () => void
   onKeyDown?:  (event: KeyboardEvent<HTMLDivElement>) => void
}

const TAB_STOPS = 'input, button:not([disabled]):not([tabindex="-1"]), [tabindex="0"]'

/** Tab goes round inside the dialog. */
function trapTab(event: KeyboardEvent<HTMLDivElement>): void {
   const stops = [...event.currentTarget.querySelectorAll<HTMLElement>(TAB_STOPS)]
   const [first, last] = [stops.at(0), stops.at(-1)]
   const isOutside = event.target === event.currentTarget
   if (event.target !== (event.shiftKey ? first : last) && !(isOutside && event.shiftKey)) return
   event.preventDefault()
   const next = event.shiftKey ? last : first
   next?.focus()
}

/** The dialog of the picker and its keys. They stop here: it may stand over another dialog, which reads them too. */
export function PickerFrame({ title, subtitle, className, footer, scrollBody, bodyClassName, children, onClose, onEscape = onClose, onKeyDown }: PickerFrameProps) {
   function handleKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
      if (event.key === 'Tab') trapTab(event)
      else if (event.key === 'Escape') {
         event.stopPropagation()
         onEscape()
      } else onKeyDown?.(event)
   }
   return (
      <ModalFrame
         label={title}
         dataAttributes={{ 'data-schema-picker': '' }}
         className={className}
         scrollBody={scrollBody}
         bodyClassName={bodyClassName}
         takesFocus
         onDismiss={onClose}
         onKeyDown={handleKeyDown}
         header={<ModalHeader title={title} subtitle={subtitle} />}
         footer={<div className="flex items-center justify-end gap-2 border-t border-border px-4 py-3">{footer}</div>}
      >
         {children}
      </ModalFrame>
   )
}
