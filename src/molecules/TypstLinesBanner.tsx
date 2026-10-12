/*
 * The strip above the pages while a table's lines are being edited, in template mode's place: what is being edited,
 * how to leave, a Done button, and under it the tools: Select cells, Pen or Eraser, the Apply lines menu (enabled
 * with a range), the weight and the color the next lines take. Custom color is a palette that opens the app's color
 * popover; once a color is picked, a dot of it sits on the palette's corner.
 */

// -- React Imports --
import { useRef } from 'react'

// -- Icon Imports --
import { Check, ChevronDown, Eraser, MousePointer2, Palette, Pencil } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

// -- Component Imports --
import { Button } from '../atoms/Button'
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'
import { TableLinesGlyph } from '../atoms/TableLinesGlyph'
import { ColorSwatchPopover } from './ColorSwatchField'
import { ContextMenu, type ContextMenuEntry } from './ContextMenu'

// -- Type Imports --
import type { LinesTool, TypstTableLinesMode } from '../hooks/useTypstTableLinesMode'
import type { T } from '../lib/i18n'
import type { TableLineColor, TableLineStyle, TableLineWeight } from '../lib/typst/model/types'
import type { BorderAction } from '../lib/typst/tableLinesGeometry'

// #############
// # CONSTANTS #
// #############

const WEIGHTS: readonly TableLineWeight[] = ['thin', 'medium', 'thick']

const COLORS: readonly TableLineColor[] = ['rule', 'text', 'accent', 'custom']

// The Apply lines menu, in Excel's groups.
const BORDER_GROUPS: readonly (readonly BorderAction[])[] = [
   ['all', 'outside', 'inside'],
   ['top', 'bottom', 'left', 'right'],
   ['insideHorizontal', 'insideVertical'],
   ['clear'],
]

const SEPARATOR = <span aria-hidden="true" className="h-[18px] w-px shrink-0 bg-border" />

// ###########
// # HELPERS #
// ###########

function weightLabel(weight: TableLineWeight, t: T): string {
   switch (weight) {
      case 'thin':   return t.typstLinesThin
      case 'medium': return t.typstLinesMedium
      case 'thick':  return t.typstLinesThick
   }
}

function colorLabel(color: TableLineColor, t: T): string {
   switch (color) {
      case 'rule':   return t.typstLinesColorRule
      case 'text':   return t.typstLinesColorText
      case 'accent': return t.typstLinesColorAccent
      case 'custom': return t.typstLinesColorCustom
   }
}

function borderLabel(action: BorderAction, t: T): string {
   switch (action) {
      case 'all':              return t.typstLinesAll
      case 'outside':          return t.typstLinesOutside
      case 'inside':           return t.typstLinesInside
      case 'top':              return t.typstLinesTop
      case 'bottom':           return t.typstLinesBottom
      case 'left':             return t.typstLinesLeft
      case 'right':            return t.typstLinesRight
      case 'insideHorizontal': return t.typstLinesInsideHorizontal
      case 'insideVertical':   return t.typstLinesInsideVertical
      case 'clear':            return t.typstLinesClear
   }
}

// #############
// # COMPONENT #
// #############

interface TypstLinesBannerProps {
   mode:    TypstTableLinesMode
   /** The color a line style prints in, as a CSS color. */
   paintOf: (style: TableLineStyle) => string
}

export function TypstLinesBanner({ mode, paintOf }: TypstLinesBannerProps) {
   const { t } = useLang()
   const colorsRef = useRef<HTMLDivElement>(null)
   const [before, after = ''] = t.typstLinesBannerRest.split('{table}')

   const menuEntries: ContextMenuEntry[] = [
      ...(mode.rangeText === null ? [] : [{ type: 'header' as const, label: mode.rangeText }]),
      ...BORDER_GROUPS.flatMap((group, index): ContextMenuEntry[] => [
         ...(index === 0 ? [] : [{ type: 'separator' as const }]),
         ...group.map((action): ContextMenuEntry => ({
            label:    borderLabel(action, t),
            icon:     <TableLinesGlyph name={`border-${action}`} size={14} />,
            onSelect: () => mode.apply(action),
         })),
      ]),
   ]

   function pickColor(color: TableLineColor): void {
      const options = colorsRef.current?.querySelectorAll('[role="radio"]')
      const anchor = options?.[COLORS.indexOf(color)]?.getBoundingClientRect() ?? null
      mode.pickColor(color, anchor)
   }

   return (
      <div className="flex shrink-0 flex-col border-b border-accent/40 bg-[color-mix(in_srgb,var(--color-accent)_9%,var(--color-bg))] text-xs leading-4 text-text">
         <div className="flex items-center gap-2 pb-1 pl-3 pr-2 pt-1.5">
            <span className="shrink-0 text-accent"><TableLinesGlyph name="custom" size={14} /></span>
            <span className="min-w-0">
               <b className="font-semibold text-accent">{t.typstLinesBannerTitle}</b>
               {' '}{before}{mode.tableName}{after}{' '}
               <kbd className="rounded border border-border bg-el px-1 font-mono text-[11px] leading-4">{t.typstTemplateBannerKey}</kbd>
               {' '}{t.typstTemplateBannerLeave}
            </span>
            <span className="flex-1" />
            <Button variant="default" size="sm" onClick={mode.leave}>
               <Check size={13} />
               {t.typstTemplateDone}
            </Button>
         </div>
         <div className="flex items-center gap-2 pb-[7px] pl-3 pr-2 pt-0.5">
            <SegmentedIconToggle<LinesTool>
               options={[
                  { value: 'select', label: t.typstLinesSelectCells, icon: <MousePointer2 size={16} /> },
                  { value: 'pen',    label: t.typstLinesPen,         icon: <Pencil size={16} /> },
                  { value: 'eraser', label: t.typstLinesEraser,      icon: <Eraser size={16} /> },
               ]}
               value={mode.tool}
               onChange={mode.setTool}
               ariaLabel={t.typstLinesTool}
               iconOnly
            />
            {SEPARATOR}
            <Button
               variant="default"
               size="sm"
               disabled={!mode.canApply}
               title={mode.canApply ? t.typstLinesApplyTitle : t.typstLinesApplyDisabled}
               className="disabled:cursor-default disabled:opacity-50"
               onClick={event => {
                  const rect = event.currentTarget.getBoundingClientRect()
                  mode.openApplyMenu(rect.left, rect.bottom + 4)
               }}
            >
               <TableLinesGlyph name="border-all" size={13} />
               {t.typstLinesApply}
               <ChevronDown size={12} className="-ml-0.5 opacity-70" />
            </Button>
            {SEPARATOR}
            <SegmentedIconToggle<TableLineWeight>
               options={WEIGHTS.map(weight => ({ value: weight, label: weightLabel(weight, t), icon: <TableLinesGlyph name={`weight-${weight}`} /> }))}
               value={mode.weight}
               onChange={mode.setWeight}
               ariaLabel={t.typstLinesWeight}
               iconOnly
            />
            <div ref={colorsRef}>
               <SegmentedIconToggle<TableLineColor>
                  options={COLORS.map(color => ({
                     value: color,
                     label: colorLabel(color, t),
                     icon:  color === 'custom' ? (
                        <span className="line-color-custom" data-line-color-custom="">
                           <Palette size={14} />
                           {mode.pickedHex !== null && <span className="line-color-dot" style={{ background: mode.pickedHex }} />}
                        </span>
                     ) : (
                        <span
                           className="block h-3.5 w-3.5 rounded shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-text)_30%,transparent)]"
                           style={{ background: paintOf({ weight: 'thin', color }) }}
                        />
                     ),
                  }))}
                  value={mode.color}
                  onChange={pickColor}
                  ariaLabel={t.typstLinesColor}
                  iconOnly
               />
            </div>
            <span className="flex-1" />
         </div>
         {mode.applyMenu !== null && (
            <ContextMenu position={mode.applyMenu} entries={menuEntries} onClose={mode.closeApplyMenu} />
         )}
         {mode.swatchAnchor !== null && (
            <ColorSwatchPopover
               anchorRect={mode.swatchAnchor}
               value={mode.customHex}
               title={t.typstLinesColorTitle}
               onPick={mode.setCustomHex}
               onClose={mode.closeSwatch}
            />
         )}
      </div>
   )
}
