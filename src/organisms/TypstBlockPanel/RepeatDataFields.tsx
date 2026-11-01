/*
 * The Data section of a Repeat or of a grid repeating its row. With no array chosen yet: "No array yet" and Choose
 * an array.... With one: the array's chip with Change..., how many items the sample holds (and how many print once
 * the Items filter leaves some out), the hint for what comes next, the Items filter, the Item style rules, the
 * group's visibility, the rules inside its template, and Stop repeating. A Repeat whose array holds no item in the
 * sample shown says why no copy prints, with a sample to preview; one with a copy (a row) taller than a page in the
 * page's last compile opens with the warning, Show it (the page scrolls to the copy) and Edit the sample (the Sample
 * data window opens at the item).
 */

// -- React Imports --
import { useState } from 'react'

// -- Icon Imports --
import { Brackets, Info, TriangleAlert, X } from 'lucide-react'

// -- Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useSampleWindow } from '../../contexts/SampleWindowContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { usePressActions } from '../../hooks/usePressActions'
import { useTypstRepeatCommands } from '../../hooks/useTypstRepeatCommands'

// -- Lib Imports --
import { ownRepeatSource } from '../../lib/typst/model/pressScope'
import { repeatsPrintingNoCopy } from '../../lib/typst/press/hiddenNodes'
import { copyItemName, repeatCountsOf } from '../../lib/typst/press/repeatChrome'
import { activeSampleOf, itemCountAt } from '../../lib/typst/press/sampleValues'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'
import { TypstPanelNote } from '../../molecules/TypstPanelNote'
import { TypstRepeatArrayMenu } from '../TypstRepeatArrayMenu'
import { InsideBlockField } from '../TypstRules/InsideBlockField'
import { StyleRulesField } from '../TypstRules/StyleRulesField'
import { VisibilityField } from '../TypstRules/VisibilityField'

// -- Type Imports --
import type { CopyTrail } from '../../lib/typst/copyRegions'
import type { DataPath, NodeId } from '../../lib/typst/model/types'
import type { T } from '../../lib/i18n'
import type { RepeatHolder } from '../../lib/typst/repeatMenuEntries'

// #############
// # COMPONENT #
// #############

export function RepeatDataFields({ holder }: { holder: RepeatHolder }) {
   const { t } = useLang()
   const array = ownRepeatSource(holder)?.array
   if (array === undefined) return <RepeatArrayField holder={holder} array={undefined} />
   const nodeTarget = { kind: 'node', nodeId: holder.id } as const
   const itemsTarget = { kind: 'items', nodeId: holder.id } as const
   // A Repeat's look is its copies': only a stored style rule of its own still shows.
   const ownStyles = holder.kind === 'grid' || (holder.rules?.styles ?? []).length > 0
   return (
      <>
         <TooTallNote holder={holder} array={array} />
         <RepeatArrayField holder={holder} array={array} />
         {/* Keyed by target: a condition removed with All items or Always is kept to put back only here. */}
         <VisibilityField key={`items:${holder.id}`} target={itemsTarget} help={t.typstItemsHint} />
         <StyleRulesField target={itemsTarget} />
         <VisibilityField key={holder.id} target={nodeTarget} help={t.typstGroupVisibilityHint} />
         {ownStyles && <StyleRulesField target={nodeTarget} />}
         <InsideBlockField node={holder} />
         <StopRepeatingField holder={holder} />
      </>
   )
}

// #########
// # PARTS #
// #########

/** The array line under its chip: the item count, the printed count once a filter leaves some out, or for a grid the
 *  row's sentence. Null without a sample to count in. */
function countLine(holder: RepeatHolder, array: DataPath, counts: { printed: number; total: number } | null, t: T): string | null {
   if (counts === null) return null
   if (holder.kind === 'grid') return t.typstRepeatCountRow.replace('{array}', () => array).replace('{count}', String(counts.total))
   if (counts.printed === counts.total) return t.typstRepeatCount.replace('{count}', String(counts.total))
   return t.typstRepeatCountFiltered.replace('{shown}', String(counts.printed)).replace('{count}', String(counts.total))
}

/** Repeats for each item of: "No array yet" and Choose an array..., or the array's chip with Change..., its counts
 *  and the hint. A Repeat whose array is empty in this sample says why no copy prints. */
function RepeatArrayField({ holder, array }: { holder: RepeatHolder; array: DataPath | undefined }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const pressActions = usePressActions()
   const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
   const openMenu = (button: HTMLElement): void => {
      const box = button.getBoundingClientRect()
      setMenu({ x: box.left, y: box.bottom + 4 })
   }
   const arrayMenu = menu === null ? null : <TypstRepeatArrayMenu repeatId={holder.id} position={menu} onClose={() => setMenu(null)} />
   if (array === undefined) {
      return (
         <TypstInspectorField label={t.typstRepeatsFor}>
            <div className="text-xs text-muted">{t.typstRepeatNoArray}</div>
            <div>
               <Button size="sm" onClick={event => openMenu(event.currentTarget)}><Brackets size={13} />{t.typstRepeatChooseButton}</Button>
            </div>
            {arrayMenu}
         </TypstInspectorField>
      )
   }
   const isEmpty = holder.kind === 'repeat' && repeatsPrintingNoCopy(editing.document).get(holder.id) === 'empty'
   const withItems = isEmpty ? (editing.document.press?.samples ?? []).find(sample => itemCountAt(sample.json, array) > 0) : undefined
   const line = countLine(holder, array, repeatCountsOf(editing.document, holder.id), t)
   return (
      <>
         {isEmpty && (
            <TypstPanelNote icon={<Info size={13} />}>
               {t.typstEmptyNote}
               {withItems !== undefined && (
                  <span className="mt-1.5 flex">
                     <Button size="sm" onClick={() => pressActions.showSample(withItems.id)}>{t.typstPreviewWith.replace('{name}', () => withItems.name)}</Button>
                  </span>
               )}
            </TypstPanelNote>
         )}
         <TypstInspectorField label={t.typstRepeatsFor}>
            <div className="flex min-w-0 items-center gap-2">
               <span data-repeat-array="" className="inline-flex min-w-0 items-center gap-1 rounded bg-data/14 px-1.5 py-px font-mono text-[11.5px] text-data">
                  <Brackets size={11} className="shrink-0" /><span className="truncate">{array}</span>
               </span>
               <span className="ml-auto shrink-0">
                  <Button variant="ghost" size="sm" onClick={event => openMenu(event.currentTarget)}>{t.typstRepeatChange}</Button>
               </span>
            </div>
            {line !== null && <span data-repeat-count="" className="text-[11.5px] leading-4 text-text">{line}</span>}
            <span className="text-[11px] leading-snug text-muted">{holder.kind === 'grid' ? t.typstRowHeaderHint : t.typstRepeatDragHint}</span>
            {arrayMenu}
         </TypstInspectorField>
      </>
   )
}

/** The warning for the first copy of a Repeat (or row of a kept repeated row) the page found taller than a page: it
 *  never splits, so its end is cut off. Show it scrolls the page to the copy; Edit the sample opens the active
 *  sample at the item. */
function TooTallNote({ holder, array }: { holder: RepeatHolder; array: DataPath }) {
   const editing = useTypstEditing()
   const fact = editing.canvasFacts?.tooTallCopies?.find(entry => entry.holderId === holder.id)
   return fact === undefined ? null : <TooTallWarning holderId={holder.id} isRow={holder.kind === 'grid'} array={array} copy={fact.copy} />
}

function TooTallWarning({ holderId, isRow, array, copy }: { holderId: NodeId; isRow: boolean; array: DataPath; copy: CopyTrail }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const sampleWindow = useSampleWindow()
   const sample = activeSampleOf(editing.document.press)
   const name = copyItemName(editing.document, holderId, copy) ?? array
   return (
      <TypstPanelNote icon={<TriangleAlert size={13} />} tone="warning">
         <span data-too-tall-note="">{(isRow ? t.typstTooTallRowNote : t.typstTooTallNote).replace('{name}', () => name)}</span>
         <span className="mt-1.5 flex gap-1.5">
            <Button size="sm" onClick={() => editing.reveal(holderId, copy)}>{t.typstShowIt}</Button>
            {sample !== null && (
               <Button variant="ghost" size="sm" onClick={() => sampleWindow.open(sample.id, { focus: [...array.split('.'), copy[0]] })}>
                  {t.typstEditTheSample}
               </Button>
            )}
         </span>
      </TypstPanelNote>
   )
}

/** Stop repeating and what it does: the blocks back in place once (a grid's row printed once), the item chips they
 *  read removed in the same step. */
function StopRepeatingField({ holder }: { holder: RepeatHolder }) {
   const { t } = useLang()
   const commands = useTypstRepeatCommands()
   return (
      <div className="flex flex-col gap-1">
         <div>
            <Button variant="ghost" size="sm" onClick={() => commands.stopRepeating(holder.id)}><X size={13} />{t.typstRepeatStop}</Button>
         </div>
         <span className="text-[11px] leading-snug text-muted">{holder.kind === 'grid' ? t.typstStopRepeatingRow : t.typstStopRepeatingHint}</span>
      </div>
   )
}
