// -- Lib Imports --
import { compileStatusView, type CompileStatusInput } from '../lib/typst/compileStatusView'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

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
 *  on screen. Renders nothing before the first compile settles, unless that compile is already slow. */
export function TypstCompileStatus({ isCompact = false, ...input }: TypstCompileStatusProps) {
   const { t } = useLang()
   const view = compileStatusView(input, t)
   if (view === null) return null

   const dot = <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT_CLASS[view.dot]}`} />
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
