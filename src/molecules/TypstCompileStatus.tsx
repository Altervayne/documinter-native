// -- React Imports --
import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'

// -- Lib Imports --
import { diagnosticLines } from '../lib/typst/blockDiagnostics'
import { compileStatusView, type CompileStatusInput } from '../lib/typst/compileStatusView'

// -- Context / Hook Imports --
import { useLang } from '../contexts/LangContext'
import { useViewportClampedPosition } from '../hooks/useViewportClampedPosition'

// #############
// # CONSTANTS #
// #############

const DOT_CLASS = { green: 'bg-green', yellow: 'bg-yellow', red: 'bg-red' } as const

// #############
// # COMPONENT #
// #############

interface TypstCompileStatusProps extends CompileStatusInput {
   /** The dot alone, its words kept for the tooltip and screen readers: a toolbar short of room. */
   isCompact?: boolean
}

/** The compile status at the right of a Typst pane toolbar: what a gesture on the page is doing while it runs,
 *  "Up to date", "Compiling..." once a compile runs long enough to notice, how many blocks a good compile
 *  quarantined (red) or holds as pending (waiting), or a failure that says whether the last good version is still
 *  on screen; a click on that failure shows Typst's message. Renders nothing before the first compile settles, unless
 *  that compile is already slow. */
export function TypstCompileStatus({ isCompact = false, ...input }: TypstCompileStatusProps) {
   const { t } = useLang()
   const buttonRef = useRef<HTMLButtonElement>(null)
   const [anchor, setAnchor] = useState<DOMRect | null>(null)
   const view = compileStatusView(input, t)
   if (view === null) return null

   const dot = <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT_CLASS[view.dot]}`} />
   const failure = input.result !== null && !input.result.ok && input.hasLastGoodResult ? diagnosticLines(input.result, 'error')[0]?.message ?? null : null
   if (failure !== null) {
      return (
         <>
            <button
               ref={buttonRef}
               type="button"
               role="status"
               aria-expanded={anchor !== null}
               title={isCompact ? view.text : undefined}
               aria-label={isCompact ? view.text : undefined}
               onClick={() => setAnchor(buttonRef.current?.getBoundingClientRect() ?? null)}
               className={`flex cursor-pointer items-center gap-1.5 whitespace-nowrap text-xs text-red ${isCompact ? 'px-1' : ''}`}
            >
               {dot}
               {!isCompact && view.text}
            </button>
            {anchor !== null && <FailureNote anchor={anchor} message={failure} onClose={() => setAnchor(null)} />}
         </>
      )
   }
   if (isCompact) {
      return (
         <span role="status" title={view.text} aria-label={view.text} className="flex shrink-0 items-center px-1">
            {dot}
         </span>
      )
   }
   return (
      <span role="status" className={`flex items-center gap-1.5 whitespace-nowrap text-xs ${view.isError ? 'text-red' : 'text-muted'}`}>
         {dot}
         {view.text}
      </span>
   )
}

// ################
// # FAILURE NOTE #
// ################

interface FailureNoteProps {
   anchor:  DOMRect
   message: string
   onClose: () => void
}

/** Typst's message and what the failure means for what was typed, right-aligned under the status. */
function FailureNote({ anchor, message, onClose }: FailureNoteProps) {
   const { t } = useLang()
   const { ref, top, left } = useViewportClampedPosition<HTMLDivElement>({ type: 'rect', rect: new DOMRect(anchor.right - 320, anchor.top, anchor.width, anchor.height) })
   return createPortal(
      <>
         <div className="fixed inset-0 z-[9998]" onMouseDown={onClose} />
         <div
            ref={ref}
            role="dialog"
            className="fixed z-[9999] w-80 rounded-lg border border-border bg-raised px-3 py-2.5 text-xs shadow-xl"
            style={{ top: top + 6, left }}
            onKeyDown={event => { if (event.key === 'Escape') onClose() }}
         >
            <code className="my-1.5 block whitespace-pre-wrap rounded-md bg-red/10 px-2 py-1.5 font-mono text-[11.5px] leading-snug text-red">{message}</code>
            <p className="text-muted">{t.typstFailedKept}</p>
         </div>
      </>,
      document.body,
   )
}
