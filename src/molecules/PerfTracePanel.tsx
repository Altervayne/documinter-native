/*
 * The perf trace's panel, shown only while the trace is on: its log (lib/typst/perfTraceLog.ts), copyable, for a
 * webview whose devtools will not open. A developer tool, English only. It shows the newest SHOWN_LINES lines and
 * copies all of them: a long log laid out on every update would cost the frames it measures. The echo row switches
 * the echo between off, all and gated as a debug control; the typing bench row (lib/typst/typingBench.ts) turns the
 * bench on and runs it.
 */

// -- React Imports --
import { useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'

// -- Lib Imports --
import { clearPerfTraceLog, perfTraceLogLines, subscribePerfTraceLog } from '../lib/typst/perfTraceLog'
import { echoMode, nextEchoMode, setEchoMode } from '../lib/typst/echo/echoSwitch'
import { isTypingBenchEnabled, runTypingBench, saveBenchFixture, setTypingBenchEnabled, stopTypingBench } from '../lib/typst/typingBench'

// -- Component Imports --
import { Button } from '../atoms/Button'

// #############
// # CONSTANTS #
// #############

const SHOWN_LINES = 40

// #############
// # COMPONENT #
// #############

export function PerfTracePanel() {
   const lines = useSyncExternalStore(subscribePerfTraceLog, perfTraceLogLines)
   const [isCollapsed, setIsCollapsed] = useState(false)
   const [copyNote, setCopyNote] = useState('')
   const [currentEchoMode] = useState(echoMode)
   const [isBenchOn, setIsBenchOn] = useState(isTypingBenchEnabled)
   const [isBenchRunning, setIsBenchRunning] = useState(false)

   async function runBench(): Promise<void> {
      setIsBenchRunning(true)
      await runTypingBench()
      setIsBenchRunning(false)
   }

   async function switchEcho(): Promise<void> {
      await setEchoMode(nextEchoMode(currentEchoMode))
      window.location.reload()
   }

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
         <div className="flex items-center gap-1">
            <Button size="sm" {...keepFocus} onClick={() => void switchEcho()}>Echo: {currentEchoMode}</Button>
            <span className="text-muted">off, all (every edit), gated (only where the gate shows it, the default); reloads</span>
         </div>
         <div className="flex flex-wrap items-center gap-1">
            <Button size="sm" {...keepFocus} onClick={() => setIsBenchOn(setTypingBenchEnabled(!isBenchOn) ? !isBenchOn : isBenchOn)}>Typing bench: {isBenchOn ? 'on' : 'off'}</Button>
            {isBenchOn && (
               <>
                  <Button size="sm" {...keepFocus} onClick={() => (isBenchRunning ? stopTypingBench() : void runBench())}>{isBenchRunning ? 'Stop' : 'Run 30 s'}</Button>
                  <Button size="sm" {...keepFocus} onClick={() => void saveBenchFixture('memoir-20')}>Save memoir 20</Button>
                  <Button size="sm" {...keepFocus} onClick={() => void saveBenchFixture('memoir-100')}>Save memoir 100</Button>
               </>
            )}
         </div>
         {!isCollapsed && (
            <pre className="h-64 overflow-auto [contain:strict] whitespace-pre-wrap break-words rounded border border-border bg-canvas p-1.5 font-mono text-[11px] leading-snug">
               {lines.length === 0 ? 'No lines yet. Type in a Typst document.' : lines.slice(-SHOWN_LINES).join('\n')}
            </pre>
         )}
         <span className="text-muted">Ctrl+Alt+Shift+T turns the trace off</span>
      </div>,
      document.body,
   )
}
