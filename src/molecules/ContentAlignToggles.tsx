/*
 * Align content as two icon toggles on one row: left, centered or right, then top, middle or bottom. Shared by a
 * placed frame's Align content and a grid cell's. `verticalRefusal` disables the vertical toggle, keeping its value,
 * and is its options' tooltip.
 */

// -- Icon Imports --
import {
   AlignHorizontalJustifyCenter, AlignHorizontalJustifyEnd, AlignHorizontalJustifyStart,
   AlignVerticalJustifyCenter, AlignVerticalJustifyEnd, AlignVerticalJustifyStart,
} from 'lucide-react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

// -- Component Imports --
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'

// #########
// # TYPES #
// #########

export type ContentHorizontal = 'left' | 'center' | 'right'
export type ContentVertical = 'top' | 'horizon' | 'bottom'

interface ContentAlignTogglesProps {
   horizontal:          ContentHorizontal
   vertical:            ContentVertical
   onHorizontal:        (horizontal: ContentHorizontal) => void
   onVertical:          (vertical: ContentVertical) => void
   verticalRefusal?:    string
}

// #############
// # CONSTANTS #
// #############

const ICON_SIZE = 14

// #############
// # COMPONENT #
// #############

export function ContentAlignToggles({ horizontal, vertical, onHorizontal, onVertical, verticalRefusal }: ContentAlignTogglesProps) {
   const { t } = useLang()
   const isRefused = verticalRefusal !== undefined
   const verticalTitle = (title: string): string => verticalRefusal ?? title

   return (
      <div className="content-align-row">
         <SegmentedIconToggle<ContentHorizontal>
            options={[
               { value: 'left',   label: t.typstContentLeft,   title: t.typstContentAlignLeft,   icon: <AlignHorizontalJustifyStart size={ICON_SIZE} /> },
               { value: 'center', label: t.typstContentCenter, title: t.typstContentAlignCenter, icon: <AlignHorizontalJustifyCenter size={ICON_SIZE} /> },
               { value: 'right',  label: t.typstContentRight,  title: t.typstContentAlignRight,  icon: <AlignHorizontalJustifyEnd size={ICON_SIZE} /> },
            ]}
            value={horizontal}
            onChange={onHorizontal}
            ariaLabel={t.typstContentAlign}
            iconOnly
         />
         <SegmentedIconToggle<ContentVertical>
            options={[
               { value: 'top',     label: t.typstContentTop,    title: verticalTitle(t.typstContentAlignTop),    icon: <AlignVerticalJustifyStart size={ICON_SIZE} />,  disabled: isRefused },
               { value: 'horizon', label: t.typstContentMiddle, title: verticalTitle(t.typstContentAlignMiddle), icon: <AlignVerticalJustifyCenter size={ICON_SIZE} />, disabled: isRefused },
               { value: 'bottom',  label: t.typstContentBottom, title: verticalTitle(t.typstContentAlignBottom), icon: <AlignVerticalJustifyEnd size={ICON_SIZE} />,    disabled: isRefused },
            ]}
            value={vertical}
            onChange={onVertical}
            ariaLabel={t.typstContentAlign}
            iconOnly
         />
      </div>
   )
}
