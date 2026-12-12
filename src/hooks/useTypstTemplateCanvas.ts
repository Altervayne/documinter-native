/*
 * Template mode on the Typst page. In content mode the page template is filled, not built: its nodes answer a
 * click with a plain ring (a slot, to be typed in), a double-click opens template mode on them, and a drag on one
 * its lock holds is refused out loud (in a Focused document a double-click on one does nothing). In template mode the flow is inert under a veil and only the template's nodes
 * take the pointer; Escape, the banner's Done or a double-click on the veil leave. This hook holds what the page
 * needs for that, besides the chrome itself: which regions take the pointer and how they look, what a click and a
 * double-click do, the refused drag, the first-page start being dragged, the Position switch, and what the page
 * tells the panels (the template of each page, the slots printing past their boxes, the copies of a Repeat taller than
 * a page).
 */

// -- React Imports --
import { useEffect } from 'react'
import type { RefObject } from 'react'

// -- Context / Hook Imports --
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useTypstLockRefusal, type TypstLockRefusal } from './useTypstLockRefusal'
import { useTypstFirstTopDrag, type TypstFirstTopDrag } from './useTypstFirstTopDrag'
import { useTypstPositionSwitch } from './useTypstPositionSwitch'

// -- Utils Imports --
import { densityOf } from '../lib/typst/model/density'
import { findNode, regionNodeId } from '../lib/typst/model/nodeIndex'
import { isSlot } from '../lib/typst/model/slotSetting'
import { tooTallCopies } from '../lib/typst/press/repeatChrome'
import { warnOverflowFrames } from '../lib/typst/slotOverflowCue'
import { canvasModeOf, doubleClickAction, templateEntryOf } from '../lib/typst/templateMode'
import { isTypingTarget } from '../lib/typingTarget'

// -- Type Imports --
import type { ClickRegion, TypstPageDescriptor } from '../lib/typst/compilePreview'
import type { TypstTooTallFact } from '../contexts/TypstEditingContext'
import type { CanvasMode } from '../lib/typst/editPermissions'
import type { NodeId, PageMaster, TypstDocument } from '../lib/typst/model/types'
import type { RegionTone } from '../molecules/TypstCanvasPage'

interface TemplateCanvasOptions {
   canvasRef:     RefObject<HTMLElement | null>
   drawnDocument: TypstDocument | null
   pages:         readonly TypstPageDescriptor[]
   regions:       readonly ClickRegion[]
   /** The page template of each shown page, by page index. */
   pageMasters:   readonly PageMaster[]
}

export interface TypstTemplateCanvas {
   mode:             CanvasMode
   templateMasterId: NodeId | null
   /** The regions of one page that take the pointer in this mode, in stacking order. */
   regionsOf:        (regions: readonly ClickRegion[]) => ClickRegion[]
   toneOf:           (regionId: NodeId) => RegionTone
   /** Runs a double-click on a node of the page; false when it is the node's editor window to open instead. */
   takeDoubleClick:  (nodeId: NodeId, page: number) => boolean
   refusal:          TypstLockRefusal
   firstTop:         TypstFirstTopDrag
   switchPosition:   (itemId: NodeId, to: 'page' | 'flow') => void
   /** Whether the selection is page template content seen from content mode, which takes no toolbar or handles. */
   isFilledSelection: boolean
}

export function useTypstTemplateCanvas({ canvasRef, drawnDocument, pages, regions, pageMasters }: TemplateCanvasOptions): TypstTemplateCanvas {
   const editing = useTypstEditing()
   const { document, templateMode: templateMasterId, selectedId } = editing
   const mode = canvasModeOf(templateMasterId)
   const refusal = useTypstLockRefusal(canvasRef)
   const firstTop = useTypstFirstTopDrag(canvasRef)
   const pageMasterIds = pageMasters.map(master => master.id)
   const switchPosition = useTypstPositionSwitch({ drawnDocument, pages, regions, pageMasterIds })

   // Escape leaves template mode, unless something else takes it: a field being typed in, a menu, a dialog, the
   // editor window, or a gesture (which stops the key first).
   const { leaveTemplate, editor } = editing
   const isOpen = templateMasterId !== null
   useEffect(() => {
      if (!isOpen) return
      function handleKey(event: KeyboardEvent): void {
         if (event.key !== 'Escape' || event.defaultPrevented || isTypingTarget(event.target)) return
         if (editor !== null || window.document.querySelector('[aria-modal="true"]') !== null) return
         event.preventDefault()
         leaveTemplate()
      }
      window.addEventListener('keydown', handleKey)
      return () => window.removeEventListener('keydown', handleKey)
   }, [isOpen, editor, leaveTemplate])

   // What the panels read off the page: each page's template, the slots set to Warn printing past their boxes, and the
   // copies of Repeats taller than a page. Noted again once a change of tab has cleared them.
   const { noteCanvasFacts } = editing
   const hasFacts = editing.canvasFacts !== null
   const pageMasterKey = pageMasterIds.join(' ')
   const warnOverflowCount = drawnDocument === null ? 0 : warnOverflowFrames(drawnDocument, regions).length
   const tooTallKey = JSON.stringify(drawnDocument === null ? [] : tooTallCopies(drawnDocument, regions).map(({ holderId, copy, page }) => ({ holderId, copy, page })))
   useEffect(() => {
      noteCanvasFacts({ pageMasterIds: pageMasterKey === '' ? [] : pageMasterKey.split(' '), warnOverflowCount, tooTallCopies: JSON.parse(tooTallKey) as TypstTooTallFact[] })
   }, [pageMasterKey, warnOverflowCount, tooTallKey, hasFacts, noteCanvasFacts])

   // An empty grid cell's region stands for its grid.
   const regionOf = (regionId: NodeId) => findNode(document, regionNodeId(document, regionId))
   const selectedLocation = selectedId === null ? null : findNode(document, selectedId)

   return {
      mode,
      templateMasterId,
      regionsOf: pageRegions => (mode === 'template' ? pageRegions.filter(region => regionOf(region.id)?.region !== 'flow') : [...pageRegions]),
      toneOf: regionId => {
         const location = regionOf(regionId)
         if (location === null || location.region === 'flow') return 'flow'
         if (mode === 'content') return isSlot(location.node) ? 'filledSlot' : 'filled'
         const entry = templateEntryOf(document, regionId)
         if (entry === null || entry.nodeId !== regionId) return 'flow'
         return location.node.kind === 'placed' ? 'builtItem' : 'built'
      },
      takeDoubleClick: (nodeId, page) => {
         const action = doubleClickAction(document, nodeId, mode)
         if (action.kind === 'edit') return false
         // Focused has no way into the page template: the double-click is taken and does nothing.
         if (densityOf(document) === 'focused') return true
         editing.enterTemplate(action.masterId, action.selectId, page)
         return true
      },
      refusal,
      firstTop,
      switchPosition,
      isFilledSelection: mode === 'content' && selectedLocation !== null && selectedLocation.region !== 'flow',
   }
}
