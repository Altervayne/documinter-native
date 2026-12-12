/*
 * The perf trace's panel, shown only while the trace is on: its log (lib/typst/perfTraceLog.ts), copyable, for a
 * webview whose devtools will not open. A developer tool, English only.
 */

// -- React Imports --
import { useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'

// -- Lib Imports --
import { clearPerfTraceLog, perfTraceLogLines, subscribePerfTraceLog } from '../lib/typst/perfTraceLog'

// -- Component Imports --
import { Button } from '../atoms/Button'

// #############
// # COMPONENT #
// #############

export function PerfTracePanel() {
   const lines = useSyncExternalStore(subscribePerfTraceLog, perfTraceLogLines)
   const [isCollapsed, setIsCollapsed] = useState(false)
   const [copyNote, setCopyNote] = useState('')

   async function copyLog(): Promise<void> {
      try {
         await navigator.clipboard.writeText(lines.join('\n'))
         setCopyNote(`copied ${lines.length} lines`)
      } catch {
         setCopyNote('copy failed')
      }
   }

   // The buttons never take the focus, so the page's text input keeps it while typing.
   const keepFocus = { onPointerDown: (event: { preventDefault: () => void }) => event.preventDefault() }

   return createPortal(
      <div data-perf-trace-panel="" className="fixed bottom-3 left-3 z-[9998] flex w-[30rem] max-w-[calc(100vw-1.5rem)] flex-col gap-2 rounded-lg border border-border bg-panel p-2 text-xs text-text shadow-lg">
         <div className="flex items-center gap-1">
            <span className="mr-1 font-semibold">Perf trace</span>
            <Button size="sm" {...keepFocus} onClick={() => setIsCollapsed(!isCollapsed)}>{isCollapsed ? 'Show log' : 'Hide log'}</Button>
            <Button size="sm" {...keepFocus} onClick={() => void copyLog()}>Copy log</Button>
            <Button size="sm" {...keepFocus} onClick={() => { clearPerfTraceLog(); setCopyNote('') }}>Clear</Button>
            <span className="text-muted">{copyNote}</span>
         </div>
         {!isCollapsed && (
            <pre className="max-h-64 min-h-16 overflow-auto whitespace-pre-wrap break-words rounded border border-border bg-canvas p-1.5 font-mono text-[11px] leading-snug">
               {lines.length === 0 ? 'No lines yet. Type in a Typst document.' : lines.join('\n')}
            </pre>
         )}
         <span className="text-muted">Ctrl+Alt+Shift+T turns the trace off</span>
      </div>,
      document.body,
   )
}
