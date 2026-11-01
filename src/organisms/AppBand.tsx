/*
 * The band: the two rows at the top of every screen (the workspace, the Binder, Welcome, the error screens), drawn
 * once. Row 1 is 40 px and holds the wordmark, the screen's verbs and the window controls; row 2 is 36 px and
 * holds the tab strip on the workspace and the screen's own context elsewhere. 76 px in all.
 *
 * It is a layout wrapper and takes slots, not data: `rowOne` fills the space between the wordmark and the window
 * controls, `rowTwo` fills row 2. It catches nothing, so a crashed row replaces only its own row (each slot sits
 * in its own boundary), and it reads only the language (through the window controls): the error screen draws it
 * above every provider but its own LangProvider.
 *
 * Drag regions: Tauri drags only from the element carrying the attribute, never from its children. Both rows
 * carry it, so every empty stretch drags the window; a slot that fills a row also carries its own, and no button
 * sits under a carrier that relies on inheritance.
 */

// -- React Imports --
import type { ReactNode } from 'react'

// -- Util Imports --
import { ONE_LINE_LEADING } from '../lib/oneLineText'
import { isTauri } from '../lib/platform'

// -- Component Imports --
import { LogoMono } from '../atoms/Logo'
import { WindowControls } from '../molecules/WindowControls'

// #############
// # CONSTANTS #
// #############

/** The two row heights, the one place they are written. */
export const BAND_ROW_ONE_PX = 40
export const BAND_ROW_TWO_PX = 36
export const BAND_HEIGHT_PX  = BAND_ROW_ONE_PX + BAND_ROW_TWO_PX

// #########
// # TYPES #
// #########

interface AppBandProps {
   /** Everything between the wordmark and the window controls. Null: empty drag space. */
   rowOne?: ReactNode
   /** The whole of row 2. Null: empty drag space. */
   rowTwo?: ReactNode
}

// #############
// # COMPONENT #
// #############

export function AppBand({ rowOne = null, rowTwo = null }: AppBandProps) {
   return (
      <div data-app-band className="shrink-0 flex flex-col bg-band text-band-text relative z-200">
         {/* Row 1 sits above row 2, so a menu opening from it paints over the tabs. */}
         <div data-tauri-drag-region data-band-row="one" style={{ height: BAND_ROW_ONE_PX }} className="shrink-0 flex items-center pl-3 relative z-20">
            {/* The wordmark never folds. pointer-events-none lets a press on it fall through to the row, so
                grabbing the logo drags the window. It is drawn in the band's own text color to stay readable on
                every band (Color, Mono, a custom palette). */}
            <div className="shrink-0 flex items-center gap-2 pr-4 select-none pointer-events-none">
               <LogoMono className="h-[22px] w-auto text-band-text" />
               <span className="font-mono text-base leading-none font-bold tracking-[-0.02em] text-band-text">Documinter</span>
            </div>

            {/* With nothing between them (Welcome, the error screens), a spacer keeps the window controls on the
                right edge and leaves the gap draggable. */}
            {rowOne ?? <div data-tauri-drag-region className="flex-1 self-stretch" />}

            {/* Native only: isTauri() is false in the browser, so nothing renders. */}
            {isTauri() && <WindowControls />}
         </div>

         <div data-tauri-drag-region data-band-row="two" style={{ height: BAND_ROW_TWO_PX }} className="shrink-0 flex items-end relative z-10">
            {rowTwo}
         </div>
      </div>
   )
}

// ############
// # ROW TWO  #
// ############

/** A plain row-2 title for a screen that has no tabs (Welcome, the error screen): an optional icon, then the
 *  title, in the band's own tones. It is not a drag carrier; the row beside it is. */
export function BandTitle({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
   return (
      <span className={`shrink-0 inline-flex items-center gap-2 h-full px-3 text-[13px] ${ONE_LINE_LEADING} font-semibold text-band-text whitespace-nowrap select-none pointer-events-none`}>
         {icon !== undefined && <span className="flex text-band-muted">{icon}</span>}
         {children}
      </span>
   )
}
