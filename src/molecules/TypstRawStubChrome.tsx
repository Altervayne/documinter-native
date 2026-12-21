// -- React Imports --
import type { ReactNode } from 'react'

// -- Icon Imports --
import { ArrowRight, SeparatorHorizontal, TriangleAlert } from 'lucide-react'

// -- Type Imports --
import type { RawStubView } from '../lib/typst/rawQuarantine'

// -- Component Imports --
import { Button } from '../atoms/Button'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

// #############
// # CONSTANTS #
// #############

// A frame shorter than this cannot hold the label, so the label hangs above it as a tab.
const SMALL_STUB_PX = 44

// The stub reads as held out: a red frame over a faint red hatch.
const STUB_HATCH = 'repeating-linear-gradient(135deg, color-mix(in srgb, var(--color-red) 9%, transparent) 0 7px, color-mix(in srgb, var(--color-red) 4%, transparent) 7px 14px)'

const CARD_CLASSES = 'pointer-events-auto cursor-default border border-red/40 bg-raised text-xs leading-4 text-text'

// #############
// # COMPONENT #
// #############

interface TypstRawStubChromeProps {
   /** The stub's padded region box, in rendered page pixels. */
   box:                { left: number; top: number; width: number; height: number }
   raw:                RawStubView
   /** The page this piece is on: a piece after the first one is tagged as the continuation. */
   pageIndex:          number
   onGoToError:        () => void
   onReplacePageBreak?: () => void
}

/** The chrome over a raw node's stub. The stub is empty at the node's last good height, so the page does not
 *  move; the error is drawn here. A short stub hangs its label above the frame as a tab, a tall one holds it:
 *  one line for the compiler's words, a card when the app adds a sentence or an action. Only the label takes
 *  clicks; the rest falls through to the region below. */
export function TypstRawStubChrome({ box, raw, pageIndex, onGoToError, onReplacePageBreak }: TypstRawStubChromeProps) {
   const { t } = useLang()

   const goTo = (
      <Button
         variant="default"
         size="sm"
         onClick={event => {
            event.stopPropagation()
            onGoToError()
         }}
         className="shrink-0 px-2 py-0.5"
      >
         <ArrowRight size={12} />
         {t.typstGoToError}
      </Button>
   )
   const replace = raw.canReplace && onReplacePageBreak !== undefined && (
      <Button
         variant="primary"
         size="sm"
         onClick={event => {
            event.stopPropagation()
            onReplacePageBreak()
         }}
         className="shrink-0 px-2 py-0.5"
      >
         <SeparatorHorizontal size={12} />
         {t.typstRawReplaceWithPageBreak}
      </Button>
   )
   const joined = (detail: string): string => t.typstRawStubLabel.replace('{title}', () => raw.title).replace('{detail}', () => detail)

   let label: ReactNode
   if (pageIndex > raw.firstPage) {
      label = (
         <span className="absolute right-1 top-1 inline-flex items-center gap-1 whitespace-nowrap rounded bg-red px-1.5 py-px text-[10px] font-semibold leading-[15px] text-on-accent">
            <TriangleAlert size={10} />
            {t.typstRawContinued}
         </span>
      )
   } else if (box.height < SMALL_STUB_PX) {
      label = (
         <div className={`${CARD_CLASSES} absolute -top-[3px] left-0 flex max-w-full -translate-y-full items-center gap-1.5 rounded-md py-0.5 pl-2 pr-[3px] font-semibold text-red shadow-lg`}>
            <TriangleAlert size={13} className="shrink-0" />
            <span className="min-w-0 flex-1 truncate">{raw.isFocused ? joined(t.typstRawEditedInPro) : raw.title}</span>
            {replace}
            {goTo}
         </div>
      )
   } else if (!raw.isFocused && !raw.isPageEffect) {
      label = (
         <div className={`${CARD_CLASSES} absolute inset-x-1 top-1/2 flex -translate-y-1/2 items-center gap-2.5 rounded-lg py-0.5 pl-2.5 pr-[3px]`}>
            <span className="flex min-w-0 flex-1 items-center gap-1.5 font-semibold text-red">
               <TriangleAlert size={13} className="shrink-0" />
               <span className="truncate">{joined(raw.detail)}</span>
            </span>
            {goTo}
         </div>
      )
   } else {
      label = (
         <div className={`${CARD_CLASSES} absolute left-1/2 top-1/2 flex w-max max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col gap-2 rounded-lg px-3 py-2.5 shadow-xl`}>
            <span className="flex items-center gap-1.5 font-semibold text-red">
               <TriangleAlert size={13} className="shrink-0" />
               {raw.isFocused ? joined(raw.detail) : raw.title}
            </span>
            <span className="max-w-[330px] text-text/85">{raw.isFocused ? `${t.typstRawEditedInPro}.` : raw.detail}</span>
            <span className="flex gap-1.5">
               {replace}
               {goTo}
            </span>
         </div>
      )
   }

   return (
      <div
         data-raw-stub=""
         className="pointer-events-none absolute z-10 rounded-[2px] shadow-[inset_0_0_0_2px_var(--color-red)]"
         style={{ ...box, backgroundImage: STUB_HATCH }}
      >
         {label}
      </div>
   )
}
