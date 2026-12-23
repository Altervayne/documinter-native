/* The caption of an image or a table, and the way to the style every caption of the document prints in. */

// -- Context / Lib / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstNodeOperations } from '../../hooks/useTypstNodeOperations'

// -- Component Imports --
import { TypstInspectorField } from '../../molecules/TypstInspectorField'
import { PANEL_INPUT_CLASS } from '../../molecules/typstPanelClasses'
import { StyleLink } from './StyleLink'

// -- Type Imports --
import type { BlockNode } from '../../lib/typst/model/types'

export function CaptionFields({ leaf }: { leaf: BlockNode }) {
   const { t } = useLang()
   const operations = useTypstNodeOperations(leaf.id)
   if (operations === null) return null
   return (
      <>
         <TypstInspectorField label={t.typstCanvasImageCaption}>
            <input
               type="text"
               value={leaf.caption ?? ''}
               aria-label={t.typstCanvasImageCaption}
               onChange={event => {
                  const next = event.target.value
                  operations.patchLeaf({ caption: next === '' ? undefined : next }, 'caption')
               }}
               className={PANEL_INPUT_CLASS}
            />
         </TypstInspectorField>
         <StyleLink label={t.typstCaptionStyle} styleId="caption" name={t.typstStyleCaption} />
      </>
   )
}
