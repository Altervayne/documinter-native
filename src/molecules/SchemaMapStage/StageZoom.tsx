// -- React Imports --
import { useSyncExternalStore } from 'react'

// -- Library Imports --
import { Maximize, Minus, Plus } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Utils Imports --
import { clsx } from '../../lib/clsx'
import { ZOOM } from './mapStage'

// -- Type Imports --
import type { ReactNode } from 'react'
import type { MapStage } from './mapStage'

/** The scale of the map, the ways to change it and the one back to the whole of it. */
export function StageZoom({ stage, className = 'map-panel p-0.5' }: { stage: MapStage; className?: string }) {
   const { t } = useLang()
   const percent = useSyncExternalStore(stage.subscribe, () => Math.round(stage.scale() * 100))
   return (
      <div data-map-zoom="" className={clsx('flex items-center gap-0.5', className)}>
         <ZoomButton label={`${t.typstZoomOut} (-)`} onPress={() => stage.zoomTo(stage.scale() / ZOOM.button)}><Minus size={15} /></ZoomButton>
         <button type="button" title={`${t.schemaMapZoomReset} (0)`} onClick={() => stage.zoomTo(1)} className="min-w-[46px] cursor-pointer rounded-md py-[3px] text-center font-mono text-xs leading-[18px] text-text hover:bg-hover">{percent}%</button>
         <ZoomButton label={`${t.typstZoomIn} (+)`} onPress={() => stage.zoomTo(stage.scale() * ZOOM.button)}><Plus size={15} /></ZoomButton>
         <ZoomButton label={`${t.schemaMapFit} (1)`} onPress={stage.fit}><Maximize size={15} /></ZoomButton>
      </div>
   )
}

function ZoomButton({ label, onPress, children }: { label: string; onPress: () => void; children: ReactNode }) {
   return <button type="button" title={label} aria-label={label} onClick={onPress} className="grid h-6 w-6 cursor-pointer place-items-center rounded-md text-muted hover:bg-hover hover:text-text">{children}</button>
}
