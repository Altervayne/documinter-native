// -- React Imports --
import { useEffect, useRef, useState } from 'react'

// -- Icon Imports --
import { FileCode2, Lock } from 'lucide-react'

// -- Type Imports --
import type { NodeId } from '../lib/typst/model/types'

// -- Lib / Context / Hook Imports --
import { MAIN_FILE, bundleFiles } from '../lib/typst/sourceWriter'
import { fileOfNode, nodeAtTextOffset, nodeRangeInFile } from '../lib/typst/sourceSelection'
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useTypstSourceBundle } from '../hooks/useTypstSourceBundle'

// #############
// # CONSTANTS #
// #############

// Room kept above a highlighted range taller than the view, so its first line is not flush with the edge.
const TALL_RANGE_MARGIN_PX = 24

// ###########
// # HELPERS #
// ###########

/** Scrolls `scroller` so `target` shows: centered when it fits, its top near the top when it is taller than the
 *  view, and not at all when it is already in full view. */
function scrollRangeIntoView(scroller: HTMLElement, target: Element): void {
   const scrollerRect = scroller.getBoundingClientRect()
   const targetRect = target.getBoundingClientRect()
   if (targetRect.top >= scrollerRect.top && targetRect.bottom <= scrollerRect.bottom) return
   const offsetTop = scroller.scrollTop + targetRect.top - scrollerRect.top
   const top = targetRect.height > scroller.clientHeight
      ? offsetTop - TALL_RANGE_MARGIN_PX
      : offsetTop - (scroller.clientHeight - targetRect.height) / 2
   scroller.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
}

function fileLabel(path: string): string {
   return path.replace(/^\//, '')
}

// #############
// # COMPONENT #
// #############

interface TypstSourcePaneProps {
   title:     string
   docTheme:  'light' | 'dark'
   docAccent: string
}

/** The generated Typst source of the document, read only: the main file and, one click away, the side files it
 *  includes (equations, raw blocks). The selected node's text is highlighted and scrolled to, in the file that
 *  holds it; a click in the source selects the innermost node there. */
export function TypstSourcePane({ title, docTheme, docAccent }: TypstSourcePaneProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const bundle = useTypstSourceBundle(editing.document, { title, docTheme, docAccent })
   const [chosenFile, setChosenFile] = useState(MAIN_FILE)
   const [followedSelection, setFollowedSelection] = useState<NodeId | null>(null)
   const scrollRef = useRef<HTMLDivElement>(null)
   const codeRef = useRef<HTMLPreElement>(null)
   const markRef = useRef<HTMLElement>(null)
   // A node selected by a click in this pane is already in view here: only the page scrolls to it.
   const selectedHere = useRef<NodeId | null>(null)

   const { selectedId } = editing

   // A node selected elsewhere brings its file up, unless the file on show already holds it.
   if (bundle !== null && selectedId !== followedSelection) {
      setFollowedSelection(selectedId)
      const file = selectedId === null ? null : fileOfNode(bundle.sourceMap, selectedId, chosenFile)
      if (file !== null && file !== chosenFile) setChosenFile(file)
   }

   const files = bundle === null ? [] : bundleFiles(bundle)
   const activeFile = files.some(file => file.path === chosenFile) ? chosenFile : MAIN_FILE
   const text = files.find(file => file.path === activeFile)?.text ?? ''
   const range = bundle === null || selectedId === null ? null : nodeRangeInFile(bundle.sourceMap, selectedId, activeFile, text)
   const rangeStart = range?.start ?? null

   useEffect(() => {
      if (selectedId !== null && selectedHere.current === selectedId) return
      selectedHere.current = null
      const scroller = scrollRef.current
      const mark = markRef.current
      if (scroller !== null && mark !== null) scrollRangeIntoView(scroller, mark)
   }, [selectedId, activeFile, rangeStart])

   function handleMouseUp(): void {
      const selection = window.getSelection()
      const code = codeRef.current
      if (bundle === null || code === null || selection === null || !selection.isCollapsed || selection.anchorNode === null) return
      if (!code.contains(selection.anchorNode)) return
      const before = window.document.createRange()
      before.setStart(code, 0)
      before.setEnd(selection.anchorNode, selection.anchorOffset)
      const nodeId = nodeAtTextOffset(bundle.sourceMap, activeFile, text, before.toString().length)
      if (nodeId === null) return
      selectedHere.current = nodeId
      editing.reveal(nodeId)
   }

   if (bundle === null) {
      return <div className="flex h-full items-center justify-center bg-bg text-xs text-muted/60">{t.typstSourcePreparing}</div>
   }

   const lineCount = text.split('\n').length
   const lineNumbers = Array.from({ length: lineCount }, (_, index) => index + 1).join('\n')

   return (
      <div className="flex h-full min-h-0 flex-col bg-bg">
         <div className="flex shrink-0 items-center gap-1 border-b border-border bg-raised px-2 py-1.5">
            <div role="tablist" aria-label={t.typstSourceFiles} className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
               {files.map(file => {
                  const isActive = file.path === activeFile
                  return (
                     <button
                        key={file.path}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        title={fileLabel(file.path)}
                        onClick={() => setChosenFile(file.path)}
                        className={`flex max-w-[14rem] shrink-0 items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[11px] transition-colors cursor-pointer ${
                           isActive ? 'border-accent/50 bg-accent/10 text-accent' : 'border-border text-muted hover:bg-accent/8 hover:text-text'
                        }`}
                     >
                        <FileCode2 size={12} className="shrink-0" />
                        <span className="truncate">{fileLabel(file.path)}</span>
                     </button>
                  )
               })}
            </div>
            <span className="flex shrink-0 items-center gap-1 text-[11px] text-muted/70">
               <Lock size={11} />
               {t.typstSourceReadOnly}
            </span>
         </div>

         <div ref={scrollRef} className="min-h-0 flex-1 overflow-auto">
            <div className="flex min-w-max font-mono text-xs leading-[18px]">
               <pre aria-hidden="true" className="sticky left-0 shrink-0 select-none border-r border-border bg-raised px-2 py-2 text-right text-muted/55">
                  {lineNumbers}
               </pre>
               <pre ref={codeRef} onMouseUp={handleMouseUp} className="flex-1 whitespace-pre px-3 py-2 text-text">
                  {range === null ? text : (
                     <>
                        {text.slice(0, range.start)}
                        <mark ref={markRef} className="rounded-sm bg-accent/20 text-inherit shadow-[inset_0_0_0_1px_var(--color-accent)]">
                           {text.slice(range.start, range.end)}
                        </mark>
                        {text.slice(range.end)}
                     </>
                  )}
               </pre>
            </div>
         </div>
      </div>
   )
}
