/*
 * The lift: a placed item's own pixels taken off its page, so a drag moves the real item over the page with no
 * compile per pointer move. The native side renders, from the compile the page came from, the page without the
 * item (the base) and the item alone on a transparent layer, both served by the `typstpage` scheme, and says where
 * the layer sits on the page. A page the native side no longer holds, or an item it cannot find, fails the request;
 * the drag then shows an outline instead.
 */

// -- Library Imports --
import { convertFileSrc, invoke } from '@tauri-apps/api/core'

// -- Type Imports --
import type { NodeId } from './model/types'
import type { PageRect } from './pageContentArea'

// -- Platform Imports --
import { isTauri } from '../platform'

// -- Utils Imports --
import { placedLabel } from './emitNode'
import { nowMs } from './perfTrace'
import { msSince, traceLift } from './liftTrace'
import { reportError } from '../errors'

// #########
// # TYPES #
// #########

/** The two images of a lift, as URLs the webview loads, and where the layer sits on its page, in points. */
export interface LiftedPixels {
   baseUrl:  string
   layerUrl: string
   layer:    PageRect
}

/** The native command's answer: scheme paths and the layer's box. */
interface NativeLift {
   basePath:  string
   layerPath: string
   layer:     PageRect
}

// #############
// # CONSTANTS #
// #############

const PAGE_IMAGE_SCHEME = 'typstpage'

// ##############
// # PUBLIC API #
// ##############

/** Lifts the placed item `placedId` off the page whose image has `pageHash`, at `pixelsPerPt`, and waits until
 *  both images have decoded, so they show at once. Null when there is no native side, or the lift fails. */
export async function liftPlacedItem(pageHash: string, placedId: NodeId, pixelsPerPt: number): Promise<LiftedPixels | null> {
   if (!isTauri()) return null
   const label = placedLabel(placedId)
   const startedAtMs = nowMs()
   traceLift('request', { pageHash, label, pixelsPerPt })
   try {
      const lift = await invoke<NativeLift>('typst_lift', { pageHash, label, pixelsPerPt })
      const pixels: LiftedPixels = {
         baseUrl:  convertFileSrc(lift.basePath, PAGE_IMAGE_SCHEME),
         layerUrl: convertFileSrc(lift.layerPath, PAGE_IMAGE_SCHEME),
         layer:    lift.layer,
      }
      traceLift('answer', { label, ms: msSince(startedAtMs), baseUrl: pixels.baseUrl, layerUrl: pixels.layerUrl, layer: pixels.layer })
      await Promise.all([decodeImage('base', pixels.baseUrl, startedAtMs), decodeImage('layer', pixels.layerUrl, startedAtMs)])
      return pixels
   } catch (error) {
      traceLift('failed, the item stays drawn in place', { label, ms: msSince(startedAtMs), error: String(error) })
      reportError('typst.lift', error, {}, { kind: 'degraded' })
      return null
   }
}

async function decodeImage(part: 'base' | 'layer', url: string, startedAtMs: number): Promise<void> {
   const image = new Image()
   image.src = url
   try {
      await image.decode()
   } catch (error) {
      traceLift(`${part} did not decode`, { url, ms: msSince(startedAtMs), error: String(error) })
      throw error
   }
   traceLift(`${part} decoded`, { url, ms: msSince(startedAtMs), width: image.naturalWidth, height: image.naturalHeight })
}
