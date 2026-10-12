// -- Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstNodeOperations } from '../../hooks/useTypstNodeOperations'

// -- Component Imports --
import { TypstInspectorField } from '../../molecules/TypstInspectorField'
import { PANEL_INPUT_CLASS } from '../../molecules/typstPanelClasses'

// -- Type Imports --
import type { BlockNode } from '../../lib/typst/model/types'

/** The Link section's one field: the id a link elsewhere in the document points to. Emptied, it is removed. */
export function LinkField({ leaf, autoFocus = false }: { leaf: BlockNode; autoFocus?: boolean }) {
   const { t } = useLang()
   const operations = useTypstNodeOperations(leaf.id)
   if (operations === null) return null
   return (
      <TypstInspectorField label={t.typstCanvasAnchor}>
         <input
            ref={input => { if (autoFocus && input !== null && input.ownerDocument.activeElement !== input) input.focus() }}
            type="text"
            value={leaf.handle ?? ''}
            spellCheck={false}
            placeholder={t.typstCanvasAnchorPlaceholder}
            aria-label={t.typstCanvasAnchor}
            onChange={event => {
               const next = event.target.value.trim()
               operations.patchLeaf({ handle: next === '' ? undefined : next }, 'handle')
            }}
            className={`${PANEL_INPUT_CLASS} font-mono`}
         />
      </TypstInspectorField>
   )
}
