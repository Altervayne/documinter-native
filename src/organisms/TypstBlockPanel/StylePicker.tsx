/*
 * The style a paragraph prints in: a list of Body and the author's styles, each in its own look, ended by a new style
 * made from the paragraph. Each choice is one undo step.
 */

// -- Icon Imports --
import { Palette, Plus } from 'lucide-react'

// -- Context / Lib Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useTypstShell } from '../../contexts/typstShell'
import { applyStyle, createStyle } from '../../lib/typst/model/styleOperations'
import { TYPST_CUSTOM_STYLES_UNDO_KIND } from '../../lib/typst/model/undoKinds'
import { shownStyles } from '../../lib/typst/styles/accent'
import { customCardId, customStyleIdOf, isCustomCard, type StyleCardId } from '../../lib/typst/styles/resolve'
import { namedEntry } from '../../lib/typst/styles/styleEntries'
import { styleName } from '../../lib/typst/styles/styleName'

// -- Component Imports --
import { SelectMenu, type SelectMenuOption } from '../../molecules/SelectMenu'
import { StyleSample } from '../TypstStylesPanel/StyleSample'
import { followedPoints } from '../TypstStylesPanel/styleLabels'

// -- Type Imports --
import type { NodeId } from '../../lib/typst/model/types'

const NEW_STYLE = 'new-style'

export function StylePicker({ paragraphId, styleId }: { paragraphId: NodeId; styleId: StyleCardId }) {
   const { t } = useLang()
   const { document, commit } = useTypstEditing()
   const shell = useTypstShell()
   const styles = shownStyles(document.styles, document.press)

   const choose = (value: StyleCardId | typeof NEW_STYLE): void => {
      if (value !== NEW_STYLE) {
         commit(TYPST_CUSTOM_STYLES_UNDO_KIND, current => applyStyle(current, paragraphId, isCustomCard(value) ? customStyleIdOf(value) : null), { coalesce: false })
         return
      }
      const newId = crypto.randomUUID()
      commit(TYPST_CUSTOM_STYLES_UNDO_KIND, current => createStyle(current, newId, t.typstStyleNew, paragraphId), { coalesce: false })
      shell?.requestStyleName(customCardId(newId))
   }
   const cards: StyleCardId[] = ['body', ...(styles.custom ?? []).map(style => customCardId(style.id))]
   const options: SelectMenuOption<StyleCardId | typeof NEW_STYLE>[] = cards.map(cardId => ({
      value:        cardId,
      label:        styleName(t, cardId, styles),
      title:        styleName(t, cardId, styles),
      labelContent: (
         <span className="flex min-w-[205px] flex-1 items-center gap-1.5">
            <StyleSample styles={styles} styleId={cardId} />
            <span className="style-row-value">{`${followedPoints(namedEntry(styles, cardId, 'sizePt').shown.value)} pt`}</span>
         </span>
      ),
   }))
   options.push({ value: NEW_STYLE, label: t.typstStyleNewFrom, icon: <Plus size={13} className="text-muted" />, separatorBefore: true })
   return (
      <SelectMenu
         options={options}
         value={styleId}
         onChange={choose}
         ariaLabel={t.typstTextStyle}
         triggerIcon={<Palette size={13} className="text-muted" />}
         className="h-7 w-full rounded-md border border-border bg-control pl-2 pr-7 text-xs text-text outline-none hover:bg-hover focus-visible:border-accent-fill"
      />
   )
}
