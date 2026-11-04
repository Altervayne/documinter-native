/*
 * The typing spike's on-screen panel (throwaway, shown only while the spike's switch is on): buttons for the console
 * API `typingSpike` and the spike's log, copyable, for a webview whose devtools will not open. English only, like the
 * rest of the spike.
 */

// -- React Imports --
import { useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'

// -- Lib Imports --
import { clearSpikeLog, spikeLogLines, subscribeSpikeLog } from '../../lib/typst/typingSpike/spikeLog'

// -- Component Imports --
import { Button } from '../../atoms/Button'

// #########
// # TYPES #
// #########

interface SpikeApi {
   load:       (name: 'letter' | 'tree' | 'memoir-20' | 'memoir-100') => Promise<void>
   drive:      () => void
   stop:       () => void
   fault:      () => void
   clearFault: () => void
   geometry:   (sent: boolean) => void
   editInput:  () => void
}

// ###########
// # HELPERS #
// ###########

function spikeApi(): SpikeApi | null {
   return (window as unknown as { typingSpike?: SpikeApi }).typingSpike ?? null
}

// #############
// # COMPONENT #
// #############

export function TypingSpikePanel() {
   const lines = useSyncExternalStore(subscribeSpikeLog, spikeLogLines)
   const [isGeometrySent, setIsGeometrySent] = useState(true)
   const [isCollapsed, setIsCollapsed] = useState(false)
   const [copyNote, setCopyNote] = useState('')

   function run(action: (api: SpikeApi) => void): void {
      const api = spikeApi()
      if (api === null) console.log('[typing-spike] the spike is not ready: open a Typst document first')
      else action(api)
   }

   async function copyLog(): Promise<void> {
      try {
         await navigator.clipboard.writeText(lines.join('\n'))
         setCopyNote(`copied ${lines.length} lines`)
      } catch {
         setCopyNote('copy failed')
      }
   }

   // Buttons do not take the focus, so the caret's hidden input keeps it.
   const keepFocus = { onPointerDown: (event: { preventDefault: () => void }) => event.preventDefault() }

   return createPortal(
      <div className="fixed bottom-3 left-3 z-[9998] flex w-[30rem] max-w-[calc(100vw-1.5rem)] flex-col gap-2 rounded-lg border border-border bg-panel p-2 text-xs text-text shadow-lg">
         <div className="flex flex-wrap items-center gap-1">
            <span className="mr-1 font-semibold">Typing spike</span>
            <Button size="sm" {...keepFocus} onClick={() => run(api => void api.load('letter'))}>Letter</Button>
            <Button size="sm" {...keepFocus} onClick={() => run(api => void api.load('tree'))}>Tree</Button>
            <Button size="sm" {...keepFocus} onClick={() => run(api => void api.load('memoir-20'))}>Memoir 20</Button>
            <Button size="sm" {...keepFocus} onClick={() => run(api => void api.load('memoir-100'))}>Memoir 100</Button>
            <Button size="sm" {...keepFocus} onClick={() => setIsCollapsed(!isCollapsed)}>{isCollapsed ? 'Show log' : 'Hide log'}</Button>
         </div>
         <div className="flex flex-wrap items-center gap-1">
            <Button size="sm" {...keepFocus} onClick={() => run(api => api.drive())}>Drive 30 s</Button>
            <Button size="sm" {...keepFocus} onClick={() => run(api => api.stop())}>Stop</Button>
            <Button size="sm" {...keepFocus} onClick={() => run(api => api.fault())}>Fault</Button>
            <Button size="sm" {...keepFocus} onClick={() => run(api => api.clearFault())}>Clear fault</Button>
            <Button
               size="sm"
               {...keepFocus}
               onClick={() => run(api => {
                  api.geometry(!isGeometrySent)
                  setIsGeometrySent(!isGeometrySent)
               })}
            >
               {isGeometrySent ? 'Geometry off' : 'Geometry on'}
            </Button>
            <Button size="sm" {...keepFocus} onClick={() => run(api => api.editInput())}>Input</Button>
         </div>
         {!isCollapsed && (
            <>
               <pre className="max-h-64 min-h-16 overflow-auto whitespace-pre-wrap break-words rounded border border-border bg-canvas p-1.5 font-mono text-[11px] leading-snug">
                  {lines.length === 0 ? 'No lines yet. Load a fixture, then click printed text.' : lines.join('\n')}
               </pre>
               <div className="flex items-center gap-1">
                  <Button size="sm" {...keepFocus} onClick={() => void copyLog()}>Copy log</Button>
                  <Button size="sm" {...keepFocus} onClick={() => { clearSpikeLog(); setCopyNote('') }}>Clear</Button>
                  <span className="text-muted">{copyNote}</span>
                  <span className="ml-auto text-muted">Ctrl+Alt+Shift+T turns the spike off</span>
               </div>
            </>
         )}
      </div>,
      document.body,
   )
}
