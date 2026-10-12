/*
 * The Typst page's zoom: a view of the canvas, kept per open tab for the session, never saved in the document and
 * never an undo step. Fit width is the default and draws the page as wide as the pane allows, up to 760 px; Fit
 * page fits a whole page in the pane; a percent is the page at that share of its real size, where 100% draws one
 * point as 96/72 CSS pixels (an A4 page is 793.7 px wide). The steps of zoom in and out, the menu's presets and the
 * 25-300% range are here, with the math that keeps a page point under the pointer while the zoom changes.
 */

// #########
// # TYPES #
// #########

export type CanvasZoom = { kind: 'fitWidth' } | { kind: 'fitPage' } | { kind: 'percent'; percent: number }

/** A page's size in points. */
export interface PageSize {
   widthPt:  number
   heightPt: number
}

/** The content box of the scrolling canvas, in CSS pixels: where the pages are laid out. */
export interface CanvasViewport {
   width:  number
   height: number
}

/** A point of a page held at one place of the scroll viewport while the zoom changes: the page, the point on it in
 *  points, and where it sits from the viewport's top-left corner in CSS pixels. */
export interface ZoomAnchor {
   page:  number
   point: { x: number; y: number }
   view:  { x: number; y: number }
}

/** Where a page is drawn on screen: its top-left corner and how many CSS pixels one of its points takes. */
export interface PageScreenFrame {
   left:    number
   top:     number
   pxPerPt: number
}

/** The open tabs' zooms by tab key. A tab at fit width has no entry. */
export type TabZooms = ReadonlyMap<string, CanvasZoom>

/** What a zoom button, menu item or shortcut asks: a step of the ladder, or a zoom. */
export type ZoomCommand = { kind: 'step'; direction: 1 | -1 } | { kind: 'set'; zoom: CanvasZoom }

/** The keys of a keyboard event a zoom shortcut reads. */
export interface ZoomKeys {
   key:  string
   code: string
}

// #############
// # CONSTANTS #
// #############

export const FIT_WIDTH: CanvasZoom = { kind: 'fitWidth' }

export const ZOOM_MIN_PERCENT = 25

// The cap keeps an A4 page on a 2x display near the native renderer's pixel limit, so every level sharpens.
export const ZOOM_MAX_PERCENT = 300

/** The levels zoom in and zoom out step through. */
export const ZOOM_STEPS: readonly number[] = [25, 33, 50, 67, 75, 90, 100, 110, 125, 150, 175, 200, 250, 300]

/** The levels the zoom menu offers. */
export const ZOOM_PRESETS: readonly number[] = [50, 75, 100, 150, 200, 300]

/** CSS pixels per point at 100%. */
export const CSS_PX_PER_PT = 96 / 72

/** The widest a page is drawn at fit width. */
export const FIT_WIDTH_MAX_PX = 760

// A step skips a level closer than this to the current percent, so 99.6% steps up to 110%, not to 100%.
const STEP_TOLERANCE_PERCENT = 0.5

// A Ctrl+wheel scales the zoom by e for every this many wheel pixels: the rate Chromium gives a touchpad pinch.
const WHEEL_PX_PER_E = 100

// One wheel event counts at most this many pixels, so a mouse notch (100 px or more) is one moderate step, about
// 28%, while a pinch, made of many small events, follows the fingers.
const WHEEL_EVENT_MAX_PX = 25

// A line or a page of wheel delta in pixels, for a wheel that reports in those modes.
const WHEEL_LINE_PX = 33
const WHEEL_PAGE_PX = 800

// ##########
// # LEVELS #
// ##########

export function clampZoomPercent(percent: number): number {
   if (!Number.isFinite(percent)) return 100
   return Math.min(ZOOM_MAX_PERCENT, Math.max(ZOOM_MIN_PERCENT, percent))
}

export function percentZoom(percent: number): CanvasZoom {
   return { kind: 'percent', percent: clampZoomPercent(percent) }
}

export function sameZoom(first: CanvasZoom, second: CanvasZoom): boolean {
   if (first.kind !== second.kind) return false
   return first.kind !== 'percent' || second.kind !== 'percent' || first.percent === second.percent
}

/** The next level of the step ladder above (`direction` 1) or below (-1) the shown percent, or null past the end. */
export function steppedZoomPercent(currentPercent: number, direction: 1 | -1): number | null {
   if (direction > 0) return ZOOM_STEPS.find(level => level > currentPercent + STEP_TOLERANCE_PERCENT) ?? null
   return ZOOM_STEPS.findLast(level => level < currentPercent - STEP_TOLERANCE_PERCENT) ?? null
}

/** Zoom in or out one level from the shown percent (a fit mode steps from the percent it shows); at either end of
 *  the ladder the zoom stays as it is. */
export function steppedZoom(current: CanvasZoom, shownPercent: number, direction: 1 | -1): CanvasZoom {
   const next = steppedZoomPercent(shownPercent, direction)
   return next === null ? current : percentZoom(next)
}

/** The zoom `command` leads to from `current`, shown at `shownPercent`. */
export function zoomAfter(command: ZoomCommand, current: CanvasZoom, shownPercent: number): CanvasZoom {
   return command.kind === 'step' ? steppedZoom(current, shownPercent, command.direction) : command.zoom
}

/**
 * The zoom a Ctrl shortcut asks, or null for another key: Ctrl+= or Ctrl++ zooms in, Ctrl+- out, Ctrl+0 fits the
 * width, Ctrl+1 is actual size. The digits are read from the physical key: on an AZERTY keyboard the unshifted
 * digit keys type accented letters and symbols, so the typed character is never "0" or "1".
 */
export function zoomShortcutOf(event: ZoomKeys): ZoomCommand | null {
   if (event.key === '=' || event.key === '+' || event.code === 'NumpadAdd') return { kind: 'step', direction: 1 }
   if (event.key === '-' || event.code === 'NumpadSubtract') return { kind: 'step', direction: -1 }
   if (event.code === 'Digit0' || event.code === 'Numpad0') return { kind: 'set', zoom: FIT_WIDTH }
   if (event.code === 'Digit1' || event.code === 'Numpad1') return { kind: 'set', zoom: percentZoom(100) }
   return null
}

/** The percent a level reads as: whole numbers, French with a space before the sign. */
export function zoomPercentText(percent: number, template: string): string {
   return template.replace('{percent}', String(Math.round(percent)))
}

// ##########
// # LAYOUT #
// ##########

/** The page width at fit width: the pane's width, at most 760 px. */
export function fitWidthPx(viewport: CanvasViewport): number {
   return Math.max(0, Math.min(viewport.width, FIT_WIDTH_MAX_PX))
}

/** How wide `page` is drawn at `zoom` in the canvas `viewport`, in CSS pixels. Fit page takes the pane's height and
 *  never draws wider than fit width. */
export function pageDisplayWidthPx(zoom: CanvasZoom, page: PageSize, viewport: CanvasViewport): number {
   switch (zoom.kind) {
      case 'fitWidth':
         return fitWidthPx(viewport)
      case 'fitPage':
         if (page.heightPt <= 0) return fitWidthPx(viewport)
         return Math.min(fitWidthPx(viewport), Math.max(0, viewport.height) * page.widthPt / page.heightPt)
      case 'percent':
         return clampZoomPercent(zoom.percent) / 100 * page.widthPt * CSS_PX_PER_PT
   }
}

/** The width given to a page as a style, or null at fit width, where the page fills the pane by CSS alone. */
export function explicitPageWidthPx(zoom: CanvasZoom, page: PageSize, viewport: CanvasViewport): number | null {
   return zoom.kind === 'fitWidth' ? null : pageDisplayWidthPx(zoom, page, viewport)
}

/** The percent `zoom` shows `page` at, the level the toolbar reads. */
export function effectiveZoomPercent(zoom: CanvasZoom, page: PageSize, viewport: CanvasViewport): number {
   if (zoom.kind === 'percent') return clampZoomPercent(zoom.percent)
   if (page.widthPt <= 0) return 100
   return pageDisplayWidthPx(zoom, page, viewport) / (page.widthPt * CSS_PX_PER_PT) * 100
}

// #########
// # WHEEL #
// #########

/** How much one Ctrl+wheel event scales the zoom: above 1 for a wheel turned away (zoom in), under 1 toward. */
export function wheelZoomFactor(deltaY: number, deltaMode: number): number {
   const pixels = deltaMode === 1 ? deltaY * WHEEL_LINE_PX : deltaMode === 2 ? deltaY * WHEEL_PAGE_PX : deltaY
   const counted = Math.max(-WHEEL_EVENT_MAX_PX, Math.min(WHEEL_EVENT_MAX_PX, pixels))
   return Math.exp(-counted / WHEEL_PX_PER_E)
}

/** The percent a zoom of `percent` reaches scaled by `factor`, within the range. */
export function scaledZoomPercent(percent: number, factor: number): number {
   return clampZoomPercent(percent * factor)
}

// ##########
// # ANCHOR #
// ##########

/** How far to scroll so the anchor's page point, drawn at `frame` after a zoom, sits back where it was in the
 *  viewport whose top-left corner is at `viewportOrigin` on screen. */
export function anchorScrollDelta(anchor: ZoomAnchor, frame: PageScreenFrame, viewportOrigin: { left: number; top: number }): { left: number; top: number } {
   return {
      left: frame.left + anchor.point.x * frame.pxPerPt - (viewportOrigin.left + anchor.view.x),
      top:  frame.top + anchor.point.y * frame.pxPerPt - (viewportOrigin.top + anchor.view.y),
   }
}

// ###########
// # PER TAB #
// ###########

export function zoomOfTab(zooms: TabZooms, tabKey: string | null): CanvasZoom {
   return tabKey === null ? FIT_WIDTH : zooms.get(tabKey) ?? FIT_WIDTH
}

/** `zooms` with `tabKey` at `zoom`, keeping only the tabs still open; fit width drops the entry. */
export function withTabZoom(zooms: TabZooms, tabKey: string, zoom: CanvasZoom, openTabKeys: readonly string[]): TabZooms {
   const next = new Map<string, CanvasZoom>()
   for (const [key, value] of zooms) if (openTabKeys.includes(key) && key !== tabKey) next.set(key, value)
   if (zoom.kind !== 'fitWidth') next.set(tabKey, zoom)
   return next
}
