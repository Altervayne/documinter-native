// -- React Imports --
import type { ReactNode } from 'react'

// -- Icon Imports --
import { TriangleAlert } from 'lucide-react'

// -- Util Imports --
import { clsx } from '../../lib/clsx'
import { openErrorLog } from '../../lib/errors'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { ErrorMessageBox } from './ErrorMessageBox'

// #########
// # TYPES #
// #########

interface RecoveryCardProps {
   title:    string
   /** `page` is the larger card of the page view, the writing surface. */
   size?:    'panel' | 'page'
   /** The yellow line when the surface stopped again right after a reload. */
   again?:   string | null
   /** One line on what is safe. */
   body?:    string
   /** Where the work stands, between the body and the message (the page view's save line). */
   standing?: ReactNode
   message:  string
   actions:  ReactNode
   /** The Error log link under the actions; a card in a frame of its own (a dialog, a window standing in for an
    *  editor) leaves it out. */
   logLink?: boolean
   /** Lifts the card off a dimmed backdrop. */
   raised?:  boolean
}

// #############
// # COMPONENT #
// #############

/** The card that stands in for a crashed surface: what stopped, what is safe, the real message, the ways
 *  out, and a link to the error log. */
export function RecoveryCard({ title, size = 'panel', again = null, body, standing, message, actions, logLink = true, raised = false }: RecoveryCardProps) {
   const { t } = useLang()
   const isPage = size === 'page'
   return (
      <div
         role="alert"
         className={clsx(
            'flex flex-col rounded-lg border border-red/35 bg-[color-mix(in_srgb,var(--color-red)_5%,var(--color-raised))]',
            isPage ? 'w-[540px] max-w-full gap-3.5 px-6 py-[22px] shadow-xl' : 'gap-2.5 p-3.5',
            raised && 'shadow-xl',
         )}
      >
         <div className={clsx('flex items-center gap-2 font-semibold text-text', isPage ? 'text-[15px] leading-[22px]' : 'text-[13px] leading-[18px]')}>
            <TriangleAlert size={isPage ? 18 : 15} className="shrink-0 text-red" />
            <span>{title}</span>
         </div>
         {again !== null && (
            <div className="rounded-md border border-yellow/35 bg-yellow/10 px-2 py-1.5 text-xs leading-normal text-yellow">{again}</div>
         )}
         {body !== undefined && (
            <p className={clsx('leading-[1.55] text-muted', isPage ? 'text-[13px]' : 'text-xs')}>{body}</p>
         )}
         {standing}
         <ErrorMessageBox text={message} />
         <div className="flex flex-wrap items-center gap-1.5">{actions}</div>
         {logLink && (
            <button
               type="button"
               onClick={openErrorLog}
               className="self-start text-xs text-muted underline underline-offset-2 hover:text-text cursor-pointer"
            >
               {t.errorOpenLog}
            </button>
         )}
      </div>
   )
}
