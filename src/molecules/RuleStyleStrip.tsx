/*
 * The effects of a style rule, set with the format toolbar's own controls: bold, italic, underline and
 * strikethrough as its format buttons, the text color and the background as its color buttons (the bar under
 * the glyph shows the color) opening the same color popover and palettes. An effect is set, never toggled off:
 * pressing a set button again removes the effect from the rule. The popover is portaled, so the window's
 * scrolling body never clips it.
 */

// -- React Imports --
import { useEffect, useRef, useState } from 'react'

// -- Library Imports --
import { createPortal } from 'react-dom'

// -- Icon Imports --
import { Baseline, Bold, Highlighter, Italic, PaintBucket, Strikethrough, Underline } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

// -- Lib Imports --
import { clsx } from '../lib/clsx'
import { FONT_COLOR_PALETTE, HIGHLIGHT_COLOR_PALETTE } from '../lib/constants'
import { pushRecentColor, readRecentColors } from '../lib/recentColors'

// -- Component Imports --
import { InlineColorPopover } from './InlineColorPopover'

// -- Type Imports --
import type { ReactNode } from 'react'
import type { StyleEffects } from '../lib/typst/model/ruleTypes'

// #########
// # TYPES #
// #########

type FlagEffect = 'bold' | 'italic' | 'underline' | 'strikethrough'
type ColorEffect = 'color' | 'background'

interface RuleStyleStripProps {
   effects:  StyleEffects
   /** A chip or a range of text: the background is a highlight, not a fill. */
   inline:   boolean
   onChange: <Key extends keyof StyleEffects>(key: Key, value: StyleEffects[Key] | undefined) => void
}

// #############
// # COMPONENT #
// #############

export function RuleStyleStrip({ effects, inline, onChange }: RuleStyleStripProps) {
   const { t } = useLang()
   const [openColor, setOpenColor] = useState<{ effect: ColorEffect; rect: DOMRect } | null>(null)

   function flagButton(effect: FlagEffect, icon: ReactNode, title: string): ReactNode {
      return (
         <button
            type="button"
            title={title}
            aria-label={title}
            aria-pressed={effects[effect] === true}
            className={clsx('format-button', effects[effect] === true && 'is-active')}
            onClick={() => onChange(effect, effects[effect] === true ? undefined : true)}
         >
            {icon}
         </button>
      )
   }

   function colorButton(effect: ColorEffect, icon: ReactNode, title: string): ReactNode {
      const color = effects[effect]
      return (
         <button
            type="button"
            title={title}
            aria-label={title}
            data-rule-color-trigger=""
            className={clsx('format-button', openColor?.effect === effect && 'is-active')}
            onClick={event => setOpenColor(openColor?.effect === effect ? null : { effect, rect: event.currentTarget.getBoundingClientRect() })}
         >
            <span className="color-glyph">
               {icon}
               <i style={color === undefined ? { boxShadow: 'inset 0 0 0 1px var(--color-border)' } : { background: color }} />
            </span>
         </button>
      )
   }

   const backgroundTitle = inline ? t.formatHighlightColor : t.typstRuleFill
   return (
      <div className="effects-strip">
         {flagButton('bold', <Bold size={14} />, t.formatBold)}
         {flagButton('italic', <Italic size={14} />, t.formatItalic)}
         <span className="strip-separator" />
         {flagButton('underline', <Underline size={14} />, t.formatUnderline)}
         {flagButton('strikethrough', <Strikethrough size={14} />, t.formatStrikethrough)}
         <span className="strip-separator" />
         {colorButton('color', <Baseline size={11} />, t.formatFontColor)}
         {colorButton('background', inline ? <Highlighter size={11} /> : <PaintBucket size={11} />, backgroundTitle)}
         {openColor !== null && (
            <ColorPopoverPortal
               rect={openColor.rect}
               effect={openColor.effect}
               color={effects[openColor.effect]}
               removeLabel={openColor.effect === 'color' ? t.removeFontColor : inline ? t.removeHighlightColor : t.typstRuleRemoveFill}
               onApply={color => onChange(openColor.effect, color)}
               onClose={() => setOpenColor(null)}
            />
         )}
      </div>
   )
}

// ###########
// # POPOVER #
// ###########

interface ColorPopoverPortalProps {
   rect:        DOMRect
   effect:      ColorEffect
   color:       string | undefined
   removeLabel: string
   onApply:     (color: string | undefined) => void
   onClose:     () => void
}

/** The format toolbar's color popover, placed under its button in a fixed box of the button's size. */
function ColorPopoverPortal({ rect, effect, color, removeLabel, onApply, onClose }: ColorPopoverPortalProps) {
   const { t } = useLang()
   const anchorRef = useRef<HTMLDivElement>(null)
   const [recent] = useState(() => readRecentColors())
   const palette = effect === 'color' ? FONT_COLOR_PALETTE : HIGHLIGHT_COLOR_PALETTE
   const recentKind = effect === 'color' ? 'color' : 'highlight'

   useEffect(() => {
      function handlePointerDown(event: PointerEvent): void {
         const target = event.target as Element
         // A color button toggles the popover on its own click.
         if (anchorRef.current?.contains(target) || target.closest('[data-rule-color-trigger]') !== null) return
         onClose()
      }
      document.addEventListener('pointerdown', handlePointerDown)
      return () => document.removeEventListener('pointerdown', handlePointerDown)
   }, [onClose])

   return createPortal(
      <div ref={anchorRef} className="fixed z-[9999]" style={{ top: rect.top, left: rect.left, width: rect.width, height: rect.height }}>
         <InlineColorPopover
            activeColor={color}
            anchorRef={anchorRef}
            palette={palette}
            recent={recent[recentKind]}
            paletteLabel={t.paletteColors}
            recentLabel={t.recentColors}
            removeLabel={removeLabel}
            onApply={next => {
               // A color picked off the palette joins the recent ones, as in the format toolbar.
               if (next !== undefined && !palette.some(entry => entry.toLowerCase() === next.toLowerCase())) pushRecentColor(recentKind, next)
               onApply(next === undefined ? undefined : next.toLowerCase())
            }}
            onClose={onClose}
         />
      </div>,
      document.body,
   )
}
