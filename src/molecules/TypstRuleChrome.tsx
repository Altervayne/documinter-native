/*
 * Rule chrome over a page, never printed: the indicator chip at the corner of the selected block and of a
 * hovered one carrying rules; inside the selected block, a dashed outline over each chip or range of text
 * carrying rules with its own indicator, and the indicator of each ruled row beside the table; and a hairline
 * with an eye-off tab where a node hidden by the active sample would print. A click on an indicator opens the
 * first of its rules; a click on a hairline selects the hidden node. View > Highlight data fields hides it all
 * for a clean proof.
 */

// -- Icon Imports --
import { EyeOff } from 'lucide-react'

// -- Context / Hook Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useRuleActions } from '../hooks/useRuleActions'

// -- Lib Imports --
import { nodeTextPreview } from '../lib/typst/blockKinds'
import { findNode } from '../lib/typst/model/nodeIndex'
import { nodesHiddenInActiveSample } from '../lib/typst/press/hiddenNodes'
import { hiddenMarkersOnPage, ruledPiecesOnPage, ruledRowsOnPage } from '../lib/typst/press/pageRuleMarks'
import { activeSampleOf } from '../lib/typst/press/sampleValues'
import { paddedRegionBox } from '../lib/typst/svgMetrics'
import { copyAttribute, regionOf } from '../lib/typst/copyRegions'
import { nodeRuleEntries } from '../lib/typst/rules/ruleTargets'

// -- Component Imports --
import { RuleIndicator } from './RuleIndicator'
import { TypstCanvasLabel } from './TypstCanvasLabel'

// -- Type Imports --
import type { MouseEvent } from 'react'
import type { AtomBox, RangeBox } from '../lib/typst/atomBoxes'
import type { ClickRegion } from '../lib/typst/compilePreview'
import type { RuleSite } from '../lib/typst/model/ruleSites'
import type { NodeId } from '../lib/typst/model/types'
import type { RuleEntry } from '../lib/typst/rules/ruleTargets'

interface TypstRuleChromeProps {
   page:       number
   scale:      number
   clickMap:   readonly ClickRegion[]
   atomBoxes:  readonly AtomBox[]
   rangeBoxes: readonly RangeBox[]
   selectedId: NodeId | null
   hoveredId:  NodeId | null
   /** The repeats that print no copy: their own hairline says why (TypstRepeatChrome), so they get none here. */
   noCopyIds?: ReadonlySet<NodeId>
}

const HIDDEN_TEXT_LENGTH = 40

function siteEntries(site: RuleSite): RuleEntry[] {
   return [
      ...(site.rules.visibility === undefined ? [] : [{ site, part: { kind: 'visibility' } as const, rule: site.rules.visibility }]),
      ...(site.rules.styles ?? []).map((rule, index) => ({ site, part: { kind: 'style', index } as const, rule })),
   ]
}

export function TypstRuleChrome({ page, scale, clickMap, atomBoxes, rangeBoxes, selectedId, hoveredId, noCopyIds }: TypstRuleChromeProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const actions = useRuleActions()
   const { document } = editing
   if (!editing.highlightDataFields || document.press === undefined || document.press.fields.length === 0) return null

   function openFirst(entries: readonly RuleEntry[], event: MouseEvent<HTMLSpanElement>): void {
      event.stopPropagation()
      const first = entries[0]
      if (first !== undefined) actions.openRule({ kind: 'target', target: first.site.target }, first.part, event.currentTarget.getBoundingClientRect())
   }

   /** The indicator at a block's corner, on the first page the block prints on (in the selected copy for the
    *  selection in a repeat's template). */
   function blockBadge(nodeId: NodeId | null, key: string) {
      if (nodeId === null) return null
      const first = regionOf(clickMap, nodeId, null, nodeId === selectedId ? editing.selectedCopy : null)
      const node = findNode(document, nodeId)?.node
      if (first === undefined || first.page !== page || node === undefined) return null
      const entries = nodeRuleEntries(document, node)
      if (entries.length === 0) return null
      const box = paddedRegionBox(first, scale)
      return (
         <TypstCanvasLabel key={key} className="page-rule-badge" style={{ left: box.left + box.width + 4, top: box.top - 4 }}>
            <RuleIndicator entries={entries} paper onClick={event => openFirst(entries, event)} />
         </TypstCanvasLabel>
      )
   }

   const selectedRegion = selectedId === null ? undefined : regionOf(clickMap, selectedId, page, editing.selectedCopy)
   const pieces = selectedId === null ? [] : ruledPiecesOnPage(document, selectedId, atomBoxes, rangeBoxes, page)
   const rows = selectedId === null ? [] : ruledRowsOnPage(document, selectedId, atomBoxes, page)
   const sample = activeSampleOf(document.press)
   const hidden = new Set([...nodesHiddenInActiveSample(document)].filter(nodeId => noCopyIds?.has(nodeId) !== true))
   const markers = hiddenMarkersOnPage(document, hidden, clickMap, page)

   return (
      <>
         {blockBadge(selectedId, 'selected')}
         {hoveredId !== selectedId && blockBadge(hoveredId, 'hovered')}
         {pieces.map(piece => {
            const entries = siteEntries(piece.site)
            const last = piece.boxes[piece.boxes.length - 1]
            const isRange = piece.site.target.kind === 'range'
            return (
               <span key={JSON.stringify(piece.site.target)}>
                  {piece.boxes.map((box, index) => (
                     <div key={index} className="rule-outline" style={{ left: box.x * scale - 1, top: box.y * scale - 1, width: box.width * scale + 2, height: box.height * scale + 2 }} />
                  ))}
                  <TypstCanvasLabel
                     className={isRange ? 'page-rule-badge is-inline' : 'page-rule-badge'}
                     style={isRange
                        ? { left: (last.x + last.width) * scale + 5, top: (last.y + last.height / 2) * scale }
                        : { left: (last.x + last.width) * scale + 3, top: last.y * scale - 1 }}
                  >
                     <RuleIndicator entries={entries} paper onClick={event => openFirst(entries, event)} />
                  </TypstCanvasLabel>
               </span>
            )
         })}
         {selectedRegion !== undefined && rows.map(row => {
            const entries = siteEntries(row.site)
            return (
               <TypstCanvasLabel
                  key={JSON.stringify(row.site.target)}
                  className="page-rule-badge is-inline"
                  style={{ left: (selectedRegion.x + selectedRegion.width) * scale + 12, top: row.y * scale }}
               >
                  <RuleIndicator entries={entries} paper onClick={event => openFirst(entries, event)} />
               </TypstCanvasLabel>
            )
         })}
         {markers.map(marker => {
            const node = findNode(document, marker.nodeId)?.node
            const text = node === undefined ? '' : nodeTextPreview(node, HIDDEN_TEXT_LENGTH)
            return (
               <div
                  key={`${marker.nodeId}#${copyAttribute(marker.copy) ?? ''}`}
                  data-hidden-node-id={marker.nodeId}
                  className="hidden-marker"
                  title={t.typstRuleHiddenMarker.replace('{sample}', () => sample?.name ?? '').replace('{text}', () => text)}
                  style={{ left: marker.x * scale, top: marker.y * scale, width: marker.width * scale }}
                  onClick={event => {
                     event.stopPropagation()
                     // In a repeat's template the hairline picks its copy, as a click on the copy does.
                     if (marker.copy === undefined) editing.select(marker.nodeId)
                     else editing.select(marker.nodeId, page, marker.copy)
                  }}
               >
                  <span className="hidden-marker-tab"><EyeOff size={10} /></span>
               </div>
            )
         })}
      </>
   )
}
