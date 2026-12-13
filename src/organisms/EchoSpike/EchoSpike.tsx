/*
 * The echo spike's hold on the canvas: the layer that draws typed inserts over their page (echoLayer.ts), made once
 * with the switch as it is when the canvas mounts, and the native side told whether to send the runs it reads. The
 * page's text input draws through the layer in the key's own task. A developer tool, off by default.
 */

// -- React Imports --
import { useEffect, useLayoutEffect, useState } from 'react'
import type { RefObject } from 'react'

// -- Utils Imports --
import { echoSpikeMode, syncNativeEchoSpike } from '../../lib/typst/echoSpike/echoSwitch'
import { createEchoLayer, type EchoLayer } from './echoLayer'

// -- Type Imports --
import type { ClickRegion } from '../../lib/typst/compilePreview'

// ########
// # HOOK #
// ########

/** The canvas's echo layer, or null with the switch off. `regions` are the shown compile's node boxes. */
export function useEchoSpike(canvasRef: RefObject<HTMLElement | null>, regions: readonly ClickRegion[]): EchoLayer | null {
   const [mode] = useState(echoSpikeMode)
   const [layer] = useState(() => createEchoLayer(mode))

   useLayoutEffect(() => {
      layer?.attach(canvasRef.current)
      layer?.setRegions(regions)
   })

   useEffect(() => {
      if (mode !== 'off') void syncNativeEchoSpike(mode)
   }, [mode])

   useEffect(() => () => layer?.dispose(), [layer])

   return layer
}
