/*
 * The page template's chrome over one Typst page. In content mode (a Focused document shows the slots' hint only, and no margins): the hint beside a hovered template node (what
 * a double-click does), the empty margins of a template that holds nothing yet, and the label of a refused drag.
 * In template mode: the handle on page one's veil that drags where the text starts, the Slot tag on each slot block, and
 * after a Stay on page switch the pin and the chip naming the pages the item now prints on, and the cue on a header
 * or footer band whose content runs past the paper. In both, the cue under a frame whose text runs past it. Drawn over the regions at the page's scale; only the handle and the margins take
 * the pointer.
 */

// -- Icon Imports --
import { TextCursorInput } from 'lucide-react'

// -- Type Imports --
import type { ClickRegion, TypstPageDescriptor } from '../lib/typst/compilePreview'
import type { PageMaster, TypstDocument } from '../lib/typst/model/types'
import type { OverflowCue } from '../lib/typst/slotOverflowCue'
import type { TypstTemplateCanvas } from '../hooks/useTypstTemplateCanvas'
import type { T } from '../lib/i18n'

// -- Lib / Context Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useLengthFormat } from '../hooks/useLengthFormat'
import { formatLength } from '../lib/lengthUnits'
import { movableTargetOf } from '../lib/typst/editPermissions'
import { densityOf } from '../lib/typst/model/density'
import { findNode } from '../lib/typst/model/nodeIndex'
import { isSlot } from '../lib/typst/model/slotSetting'
import { overflowCueOf } from '../lib/typst/slotOverflowCue'
import { bandLayoutRect, overflowingBands } from '../lib/typst/bandRoom'
import { isEmptyTemplate, templateEntryOf } from '../lib/typst/templateMode'
import { emptyMarginZones, firstTopMm, veilRect } from '../lib/typst/templateVeil'
import { lockLabel, scopeChipText, showsOnLabel } from '../lib/typst/templateWords'
import { PT_PER_MM } from '../lib/typst/pageContentArea'
import { regionOf } from '../lib/typst/copyRegions'

// -- Component Imports --
import { TypstCanvasLabel } from '../molecules/TypstCanvasLabel'
import { TypstLockRefusalLabel } from '../molecules/TypstLockRefusalLabel'
import { TypstOverflowCue } from '../molecules/TypstOverflowCue'
import { TypstPageItemPin } from '../molecules/TypstPageItemPin'
import { TypstTemplateHint } from '../molecules/TypstTemplateHint'
import { TypstTemplateMarginZones } from '../molecules/TypstTemplateMarginZones'
import { TypstVeilHandle } from '../molecules/TypstVeilHandle'

// A slot's tag sits this far above its block's right end.
const SLOT_TAG_GAP_PX = 3

// ###########
// # HELPERS #
// ###########

function cueText(cue: OverflowCue, t: T): string {
   switch (cue.kind) {
      case 'warn':  return t.typstSlotWarnCue
      case 'floor': return t.typstSlotFloorCue
      case 'clip':  return cue.lines === 1 ? t.typstSlotClipOne : t.typstSlotClipMany.replace('{count}', String(cue.lines))
   }
}

// #############
// # COMPONENT #
// #############

interface TypstTemplatePageChromeProps {
   pageIndex:     number
   page:          TypstPageDescriptor
   scale:         number
   /** The page template the page is laid out with, as the model holds it now. */
   master:        PageMaster
   /** The node boxes of this page, from the compile it shows, and the document it was compiled from. */
   regions:       readonly ClickRegion[]
   drawnDocument: TypstDocument
   hoveredId:     string | null
   template:      TypstTemplateCanvas
}

export function TypstTemplatePageChrome({ pageIndex, page, scale, master, regions, drawnDocument, hoveredId, template }: TypstTemplatePageChromeProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const lengthFormat = useLengthFormat()
   const { document, selectedId } = editing
   const isTemplate = template.mode === 'template'
   const selectedItem = selectedId === null ? null : movableTargetOf(document, selectedId)
   // Page template content never sits in a repeat, so a node's one region on the page is its region as a whole.
   const regionOn = (nodeId: string): ClickRegion | undefined => regionOf(regions, nodeId, null, null)
   const isSlotId = (nodeId: string): boolean => {
      const node = findNode(document, nodeId)?.node
      return node !== undefined && isSlot(node)
   }

   // The hovered template node's hint sits by the box of the node its template list holds.
   const isFocused = densityOf(document) === 'focused'
   const hoveredEntry = !isTemplate && hoveredId !== null && (!isFocused || isSlotId(hoveredId)) ? templateEntryOf(document, hoveredId) : null
   const hoveredBox = hoveredEntry === null ? undefined : regionOn(hoveredEntry.nodeId) ?? regionOn(hoveredId ?? '')
   const hoveredIsSlot = hoveredId !== null && isSlotId(hoveredId)

   const refusal = template.refusal.refusal
   const note = editing.positionNote
   const notedBox = isTemplate && note !== null && note.kind === 'page' && note.itemId === selectedId ? regionOn(note.itemId) : undefined
   const notedEntry = notedBox === undefined ? null : templateEntryOf(document, notedBox.id)

   const draggedMm = template.firstTop.draggedMm
   const isFirstPageOfTemplate = isTemplate && pageIndex === 0 && master.id === template.templateMasterId
   const veilTop = veilRect(master, pageIndex, page, draggedMm).y
   const zones = !isTemplate && !isFocused && isEmptyTemplate(document, master.id) ? emptyMarginZones(master, page) : null
   const overflowing = isTemplate && master.id === template.templateMasterId ? overflowingBands(drawnDocument, regions, page) : []

   return (
      <>
         {zones !== null && (
            <TypstTemplateMarginZones
               top={zones.top}
               bottom={zones.bottom}
               hintX={master.margins.left * PT_PER_MM}
               scale={scale}
               headerHint={t.typstTemplateMarginHeader}
               footerHint={t.typstTemplateMarginFooter}
               onEnter={() => editing.enterTemplate(master.id)}
            />
         )}
         {hoveredBox !== undefined && (
            <TypstTemplateHint
               box={hoveredBox}
               above={hoveredEntry?.region === 'footer'}
               scale={scale}
               text={hoveredIsSlot ? t.typstTemplateSlotHint : t.typstTemplateHoverHint}
            />
         )}
         {regions.map(region => {
            const cue = overflowCueOf(drawnDocument, region)
            if (cue === null) return null
            return (
               <TypstOverflowCue
                  key={`overflow-${region.id}`}
                  cue={cue}
                  box={region}
                  scale={scale}
                  text={cueText(cue, t)}
                  isActive={selectedItem === region.id}
               />
            )
         })}
         {overflowing.map(band => (
            <TypstOverflowCue
               key={`band-${band}`}
               cue={{ kind: 'warn' }}
               box={bandLayoutRect(master, band, page)}
               scale={scale}
               text={band === 'header' ? t.typstBandHeaderOverflowCue : t.typstBandFooterOverflowCue}
               isActive
               lineSide={band === 'header' ? 'below' : 'above'}
            />
         ))}
         {isTemplate && regions.map(region => isSlotId(region.id) && (
            <TypstCanvasLabel
               key={`slot-${region.id}`}
               className="pointer-events-none absolute z-20 flex -translate-x-full -translate-y-full items-center gap-1 whitespace-nowrap rounded bg-template px-1.5 text-[10px] font-semibold leading-4 text-on-template"
               style={{ left: (region.x + region.width) * scale, top: region.y * scale - SLOT_TAG_GAP_PX }}
               flip={{ side: 'above', gap: SLOT_TAG_GAP_PX, across: region.height * scale }}
            >
               <TextCursorInput size={11} />
               {t.typstStructureTagSlot}
            </TypstCanvasLabel>
         ))}
         {notedBox !== undefined && notedEntry !== null && (
            <TypstPageItemPin
               bounds={notedBox}
               scale={scale}
               label={t.typstTemplateScopeLabel.replace('{scope}', showsOnLabel(notedEntry.showsOn, t))}
               scope={scopeChipText(notedEntry.showsOn, t)}
            />
         )}
         {isFirstPageOfTemplate && (
            <TypstVeilHandle
               topPt={veilTop}
               pageWidthPt={page.widthPt}
               scale={scale}
               readout={draggedMm !== null || selectedId === null
                  ? t.typstTemplateVeilReadout.replace('{length}', () => formatLength(draggedMm ?? firstTopMm(master, page), lengthFormat))
                  : null}
               title={t.typstTemplateVeilHandle}
               isDragging={draggedMm !== null}
               onDragStart={event => template.firstTop.begin(master.id, page.heightPt, event)}
            />
         )}
         {refusal !== null && refusal.page === pageIndex && (
            <TypstLockRefusalLabel x={refusal.x} y={refusal.y} scale={scale} text={refusal.reason.kind === 'guides' ? t.typstGuidesLocked : lockLabel(refusal.reason.lock, t)} />
         )}
      </>
   )
}
