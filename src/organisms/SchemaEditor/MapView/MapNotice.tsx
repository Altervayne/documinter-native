// -- React Imports --
import { useEffect, useEffectEvent } from 'react'

// -- Component Imports --
import { TextLink } from '../TextLink'

// -- Type Imports --
import type { MapNoticeText } from './useMapEditing'

const SHOWN_MS = 7000

/** What the last drop did not do, for a moment. */
export function MapNotice({ notice, onClose }: { notice: MapNoticeText; onClose: () => void }) {
   const close = useEffectEvent(onClose)
   useEffect(() => {
      const timer = setTimeout(() => close(), SHOWN_MS)
      return () => clearTimeout(timer)
   }, [notice])
   return (
      <div role="status" data-map-tools="" className="map-notice">
         <span>{notice.text}</span>
         {notice.action !== undefined && <TextLink label={notice.action.label} onClick={notice.action.run} />}
      </div>
   )
}
