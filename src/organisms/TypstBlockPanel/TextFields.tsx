/*
 * The Text section of a text block or the title: the style it takes its look from, which a paragraph chooses, with a
 * way to that style's card in the Styles panel, and its own text color over the style's, which a document with data can
 * read from it. A color choice is one undo step.
 */

// -- Icon Imports --
import { ArrowRight, Palette } from 'lucide-react'

// -- Context / Lib Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useTypstShell } from '../../contexts/typstShell'
import { updateLeaf, updateNode } from '../../lib/typst/model/operations'
import { typstPropertyUndoKind } from '../../lib/typst/model/undoKinds'
import { shownStyles } from '../../lib/typst/styles/accent'
import { resolvedBlock } from '../../lib/typst/styles/resolve'
import { styleName } from '../../lib/typst/styles/styleName'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'
import { ColorControl } from '../TypstStylesPanel/StyleControls'
import { BlockBinding } from './BindableField'
import { StylePicker } from './StylePicker'

// -- Type Imports --
import type { ReactNode } from 'react'
import type { FieldBinding } from '../../molecules/TypstInspectorField'
import type { BlockNode, StyleColor, TitleNode } from '../../lib/typst/model/types'

// -- Style Imports --
import '../TypstStylesPanel/stylesPanel.css'

export function TextFields({ node }: { node: BlockNode | TitleNode }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const shell = useTypstShell()
   const type = node.kind === 'title' ? 'title' : node.type
   const resolved = resolvedBlock(editing.document, type, node)
   const name = styleName(t, resolved.styleId, editing.document.styles)

   const write = (color: StyleColor | undefined): void => {
      editing.commit(typstPropertyUndoKind(node.id, 'color'), document => (node.kind === 'title'
         ? updateNode(document, node.id, 'title', { color })
         : updateLeaf(document, node.id, { color })), { coalesce: false })
   }

   const colorControl = (binding?: FieldBinding): ReactNode => (
      <ColorControl
         label={t.typstTextColor}
         setTag={t.typstTextColorOwn}
         resetLabel={t.typstTextColorBack.replace('{style}', name)}
         styles={shownStyles(editing.document.styles, editing.document.press)}
         binding={binding}
         field={{
            name:         'color',
            shown:        resolved.color,
            follows:      resolvedBlock(editing.document, type, { styleId: node.kind === 'block' ? node.styleId : undefined }).color,
            followedName: name,
            set:          write,
            reset:        () => write(undefined),
         }}
      />
   )
   const readsData = node.from?.color !== undefined || (editing.document.press?.fields ?? []).length > 0

   return (
      <>
         <TypstInspectorField label={t.typstTextStyle}>
            <div className="flex items-center gap-2">
               {type === 'p' ? (
                  <span data-text-style="" className="min-w-0 flex-1"><StylePicker paragraphId={node.id} styleId={resolved.styleId} /></span>
               ) : (
                  <span data-text-style="" className="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-md border border-border bg-control px-2 text-xs text-text">
                     <Palette size={13} className="shrink-0 text-muted" />
                     <span className="min-w-0 truncate">{name}</span>
                  </span>
               )}
               {shell !== null && (
                  <Button size="sm" data-text-style-edit="" title={t.typstTextStyleOpen.replace('{style}', name)} onClick={() => shell.requestStyleCard(resolved.styleId)}>
                     {t.typstTextStyleEdit}<ArrowRight size={12} />
                  </Button>
               )}
            </div>
         </TypstInspectorField>
         {readsData ? <BlockBinding target={{ nodeId: node.id, property: 'color' }} tagsFallback>{colorControl}</BlockBinding> : colorControl()}
      </>
   )
}
