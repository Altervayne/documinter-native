// -- Icon Imports --
import { BringToFront, SendToBack } from 'lucide-react'

// -- Type Imports --
import type { NodeId } from '../lib/typst/model/types'
import type { PlacedLayer } from '../lib/typst/model/placedLayer'

// -- Context / Hook Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstNodeCommands } from '../hooks/useTypstNodeCommands'

// -- Component Imports --
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'
import { TypstInspectorField } from '../molecules/TypstInspectorField'

interface TypstLayerFieldProps {
   itemId: NodeId
   layer:  PlacedLayer | undefined
}

/** A placed item's Layer field: behind the text or in front of it (the default), one undo step. */
export function TypstLayerField({ itemId, layer }: TypstLayerFieldProps) {
   const { t } = useLang()
   const commands = useTypstNodeCommands()
   const choose = (next: PlacedLayer): void => commands.setLayer(itemId, next)
   return (
      <TypstInspectorField
         label={t.typstTemplateLayer}
         help={t.typstTemplateLayerHelp}
         reset={layer === undefined ? null : { to: t.typstTemplateLayerFront, onReset: () => choose('foreground') }}
      >
         <SegmentedIconToggle<PlacedLayer>
            options={[
               { value: 'background', label: t.typstTemplateLayerBehind, icon: <SendToBack size={13} /> },
               { value: 'foreground', label: t.typstTemplateLayerFront,  icon: <BringToFront size={13} /> },
            ]}
            value={layer ?? 'foreground'}
            onChange={choose}
            ariaLabel={t.typstTemplateLayer}
         />
      </TypstInspectorField>
   )
}
