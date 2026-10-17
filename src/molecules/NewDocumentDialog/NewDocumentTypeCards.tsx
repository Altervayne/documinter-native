// -- React Imports --
import { useRef } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'

// -- Icon Imports --
import { Check } from 'lucide-react'

// -- Atom Imports --
import { KindMark } from '../../atoms/KindMark'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Lib Imports --
import { clsx } from '../../lib/clsx'

// -- Type Imports --
import type { DocumentKind } from '../../types'

interface NewDocumentTypeCardsProps {
   value:    DocumentKind
   onChange: (kind: DocumentKind) => void
}

interface TypeCard {
   kind: DocumentKind
   icon: ReactNode
   name: string
   line: string
}

const ARROW_KEYS: ReadonlySet<string> = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'])

/**
 * The document type on two cards across the dialog: a radio group with one Tab stop, the focus on the chosen card
 * when the dialog opens. With two cards any arrow switches to the other one, moving the focus along.
 */
export function NewDocumentTypeCards({ value, onChange }: NewDocumentTypeCardsProps) {
   const { t } = useLang()
   const cardRefs = useRef(new Map<DocumentKind, HTMLButtonElement>())

   const cards: TypeCard[] = [
      { kind: 'documint', icon: <KindMark kind="documint" tone="list" size={20} />, name: t.newDocKindDocumint, line: t.newDocKindDocumintLine },
      { kind: 'typst', icon: <KindMark kind="typst" tone="list" size={20} />, name: t.newDocKindTypst, line: t.newDocKindTypstLine },
   ]

   function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, kind: DocumentKind): void {
      if (!ARROW_KEYS.has(event.key) || event.ctrlKey || event.metaKey || event.altKey) return
      event.preventDefault()
      const other: DocumentKind = kind === 'documint' ? 'typst' : 'documint'
      onChange(other)
      cardRefs.current.get(other)?.focus()
   }

   return (
      <div role="radiogroup" aria-label={t.newDocKindLabel} className="grid grid-cols-2 gap-2.5 px-4 py-3">
         {cards.map(card => {
            const isSelected = card.kind === value
            return (
               <button
                  key={card.kind}
                  ref={element => {
                     if (element === null) cardRefs.current.delete(card.kind)
                     else cardRefs.current.set(card.kind, element)
                  }}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  tabIndex={isSelected ? 0 : -1}
                  // The dialog opens with the focus on the type it opens on; later switches move it themselves.
                  autoFocus={isSelected}
                  data-new-document-kind={card.kind}
                  onClick={() => onChange(card.kind)}
                  onKeyDown={event => handleKeyDown(event, card.kind)}
                  className={clsx(
                     'relative flex items-center gap-3 py-2.5 pl-3 pr-9 rounded-lg border text-left text-text cursor-pointer transition-colors',
                     'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-fill',
                     isSelected
                        ? 'border-accent-fill bg-raised shadow-[inset_0_0_0_1px_var(--color-accent-fill)]'
                        : 'border-border bg-raised hover:border-faint',
                  )}
               >
                  <span className={clsx(
                     'flex-none size-9 inline-flex items-center justify-center rounded-md',
                     isSelected ? 'bg-accent-fill/14 text-accent-text' : 'bg-window text-muted',
                  )}>
                     {card.icon}
                  </span>
                  <span className="flex flex-col gap-0.5 min-w-0">
                     <span className="text-sm leading-5 font-semibold text-text">{card.name}</span>
                     <span className="text-xs leading-4 text-muted">{card.line}</span>
                  </span>
                  {isSelected && (
                     <span aria-hidden="true" className="absolute top-2 right-2 size-4 inline-flex items-center justify-center rounded-full bg-accent-fill text-on-accent">
                        <Check size={11} strokeWidth={3} />
                     </span>
                  )}
               </button>
            )
         })}
      </div>
   )
}
