/*
 * A callout's style and color in the Block panel, the only place a Typst callout has them (its window shows the text
 * alone): the four style presets as dots in the colors the page prints them, and Custom color, a conic dot opening
 * the app's color picker. A preset or a custom color replaces the other. A color read from the data takes the
 * rule and the 12% tint when the field gives one; the style or color picked here prints when it gives none.
 */

// -- React Imports --
import { useRef, useState } from 'react'

// -- Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstNodeOperations } from '../../hooks/useTypstNodeOperations'

// -- Lib Imports --
import { clsx } from '../../lib/clsx'
import { TYPST_DOCUMENT_LOOK } from '../../lib/typst/emitDocument'
import { resolveColors } from '../../lib/typst/documintStyle'

// -- Component Imports --
import { ColorSwatchPopover } from '../../molecules/ColorSwatchField'
import { BindableField } from './BindableField'

// -- Type Imports --
import type { CalloutStyle } from '../../types'
import type { BlockNode } from '../../lib/typst/model/types'

// #############
// # CONSTANTS #
// #############

const STYLES: readonly CalloutStyle[] = ['info', 'valid', 'warning', 'danger']

// The color the picker opens on while no custom color is set.
const PICKER_START = '#6b7280'

const DOT = 'size-5 shrink-0 cursor-pointer rounded-full border-0 p-0 transition-shadow'
const DOT_PLAIN = 'shadow-[inset_0_0_0_1px_rgba(0,0,0,0.15)] hover:shadow-[inset_0_0_0_1px_rgba(0,0,0,0.15),0_0_0_2px_var(--color-hover)]'
const DOT_SELECTED = 'shadow-[0_0_0_2px_var(--color-panel),0_0_0_3.5px_var(--color-accent-fill)]'

// #############
// # COMPONENT #
// #############

export function CalloutColorField({ leaf }: { leaf: BlockNode }) {
   const { t } = useLang()
   const operations = useTypstNodeOperations(leaf.id)
   const customButton = useRef<HTMLButtonElement>(null)
   const [popoverRect, setPopoverRect] = useState<DOMRect | null>(null)
   if (operations === null) return null

   const presets = resolveColors(TYPST_DOCUMENT_LOOK.docTheme).callout
   const style = leaf.style ?? 'info'
   const custom = leaf.calloutColor
   const hasCustom = custom !== undefined && custom !== ''

   return (
      <BindableField
         target={{ nodeId: leaf.id, property: 'calloutColor' }}
         label={t.typstCalloutColor}
         fallbackHelp={path => t.typstCalloutPresetFallback.replace('{field}', () => path)}
      >
         <div className="flex items-center gap-1.5" data-callout-presets="">
            {STYLES.map(value => {
               const isSelected = !hasCustom && style === value
               return (
                  <button
                     key={value}
                     type="button"
                     title={value}
                     aria-label={value}
                     aria-pressed={isSelected}
                     data-callout-preset={value}
                     onClick={() => operations.patchLeaf({ style: value, calloutColor: undefined }, 'calloutStyle')}
                     className={clsx(DOT, isSelected ? DOT_SELECTED : DOT_PLAIN)}
                     style={{ background: presets[value].border }}
                  />
               )
            })}
            <button
               ref={customButton}
               type="button"
               title={t.calloutCustomColor}
               aria-label={t.calloutCustomColor}
               aria-pressed={hasCustom}
               data-callout-custom=""
               data-color-swatch-trigger=""
               onClick={() => setPopoverRect(current => (current === null ? customButton.current?.getBoundingClientRect() ?? null : null))}
               className={clsx(DOT, hasCustom ? DOT_SELECTED : DOT_PLAIN)}
               style={{ background: hasCustom ? custom : 'conic-gradient(red, yellow, lime, cyan, blue, magenta, red)' }}
            />
         </div>
         {popoverRect !== null && (
            <ColorSwatchPopover
               anchorRect={popoverRect}
               value={hasCustom ? custom : PICKER_START}
               title={t.calloutCustomColor}
               resetLabel={t.calloutClearCustomColor}
               onPick={hex => operations.patchLeaf({ calloutColor: hex }, 'calloutColor')}
               onReset={() => { operations.patchLeaf({ calloutColor: undefined }, 'calloutColor'); setPopoverRect(null) }}
               onClose={() => setPopoverRect(null)}
            />
         )}
      </BindableField>
   )
}
