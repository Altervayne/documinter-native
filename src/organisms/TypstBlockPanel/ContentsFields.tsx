/*
 * The Contents section of a table of contents: its title and the heading levels it lists. A title never typed shows the
 * document language's word for it; a cleared one prints no title.
 */

// -- Context / Lib Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { updateNode } from '../../lib/typst/model/operations'
import { typstPropertyUndoKind } from '../../lib/typst/model/undoKinds'
import { contentsTitleOf } from '../../lib/typst/pageWords'

// -- Component Imports --
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'
import { PANEL_INPUT_CLASS } from '../../molecules/typstPanelClasses'
import { StyleField } from '../TypstStylesPanel/StyleField'

// -- Type Imports --
import type { ContentsNode } from '../../lib/typst/model/types'

// -- Style Imports --
import '../TypstStylesPanel/stylesPanel.css'

type Levels = '1' | '2' | '3'

const STORED_LEVELS: Record<Levels, ContentsNode['levels']> = { '1': 1, '2': 2, '3': undefined }

export function ContentsFields({ node }: { node: ContentsNode }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const defaultTitle = contentsTitleOf(editing.document.styles.text?.lang)
   const levels = String(node.levels ?? 3) as Levels
   const levelNames: Record<Levels, string> = { '1': t.typstContentsLevelsOne, '2': t.typstContentsLevelsTwo, '3': t.typstContentsLevelsThree }

   const setTitle = (title: string | undefined): void => {
      editing.commit(typstPropertyUndoKind(node.id, 'title'), document => updateNode(document, node.id, 'contents', { title }), { coalesce: title !== undefined })
   }
   const setLevels = (next: Levels): void => {
      editing.commit(typstPropertyUndoKind(node.id, 'levels'), document => updateNode(document, node.id, 'contents', { levels: STORED_LEVELS[next] }), { coalesce: false })
   }

   return (
      <>
         <StyleField
            label={t.typstContentsTitle}
            field={{
               name:    'title',
               shown:   { value: node.title ?? defaultTitle, source: node.title === undefined ? 'default' : 'set' },
               follows: { value: defaultTitle, source: 'default' },
               set:     setTitle,
               reset:   () => setTitle(undefined),
            }}
            valueText={title => title}
         >
            <input
               type="text"
               value={node.title ?? defaultTitle}
               aria-label={t.typstContentsTitle}
               onChange={event => setTitle(event.target.value)}
               className={PANEL_INPUT_CLASS}
            />
         </StyleField>
         <StyleField
            label={t.typstContentsLevels}
            field={{
               name:    'levels',
               shown:   { value: levels, source: node.levels === undefined ? 'default' : 'set' },
               follows: { value: '3', source: 'default' },
               set:     setLevels,
               reset:   () => setLevels('3'),
            }}
            valueText={value => levelNames[value]}
         >
            <SegmentedIconToggle<Levels>
               options={(['1', '2', '3'] as const).map(value => ({ value, label: levelNames[value] }))}
               value={levels}
               onChange={setLevels}
               ariaLabel={t.typstContentsLevels}
            />
            <span className="text-[11px] leading-snug text-muted">{t.typstContentsHelp}</span>
         </StyleField>
      </>
   )
}
