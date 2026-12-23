/*
 * One card of the Styles panel: a row naming a style, opening its fields under it on the same surface. The row of a
 * text style is a sample of it on paper, white in both themes like the page, so its colors read as they print.
 */

// -- React Imports --
import type { ReactNode } from 'react'

// -- Icon Imports --
import { ChevronDown, Database } from 'lucide-react'

// -- Context / Lib Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstShownStyles, useTypstStyles } from '../../contexts/TypstEditingContext'
import { isStyleChanged, namedEntry } from '../../lib/typst/styles/styleEntries'
import { followedPoints, styleName, type StyleCardId } from './styleLabels'

// -- Component Imports --
import { SetDot } from '../../atoms/SetDot'
import { StyleEditor } from './StyleEditor'
import { StyleSample } from './StyleSample'

// ##############
// # COMPONENTS #
// ##############

interface CardShellProps {
   cardId:    string
   isOpen:    boolean
   isChanged: boolean
   /** The value is read from the data, said in place of the changed dot. */
   isFromData?: boolean
   /** The row's name, as it says it to a screen reader. */
   name:      string
   sample:    ReactNode
   /** The size or the hex at the end of the row. */
   value:     string
   onToggle:  () => void
   /** A button before the arrow of an open card. */
   menu?:     ReactNode
   /** A field the name is typed in, in place of the row's sample. */
   nameField?: ReactNode
   children:  ReactNode
}

export function CardShell({ cardId, isOpen, isChanged, isFromData, name, sample, value, onToggle, menu, nameField, children }: CardShellProps) {
   const row = isOpen && menu !== undefined ? 'style-row has-menu' : 'style-row'
   const end = (
      <>
         {isFromData === true
            ? <Database size={12} data-style-bound="" className="shrink-0 text-data" />
            : <span className="flex w-1.5 shrink-0">{isChanged && <SetDot />}</span>}
         <span className="style-row-value">{value}</span>
         <ChevronDown size={13} className="style-row-chevron" />
      </>
   )
   return (
      <div className="style-card" data-style-card={cardId} data-open={isOpen ? '' : undefined}>
         {nameField === undefined
            ? <button type="button" className={row} aria-expanded={isOpen} aria-label={`${name}, ${value}`} title={name} onClick={onToggle}>{sample}{end}</button>
            : <div className={row}>{nameField}{end}</div>}
         {isOpen && menu}
         {isOpen && <div role="group" aria-label={name} className="flex flex-col gap-3 px-2.5 pt-[5px] pb-3">{children}</div>}
      </div>
   )
}

interface StyleCardProps extends Pick<CardShellProps, 'isOpen' | 'onToggle' | 'menu' | 'nameField'> {
   styleId: StyleCardId
}

export function StyleCard({ styleId, isOpen, onToggle, menu, nameField }: StyleCardProps) {
   const { t } = useLang()
   const styles = useTypstStyles()
   const shown = useTypstShownStyles()
   const name = styleName(t, styleId, styles)
   const size = namedEntry(styles, styleId, 'sizePt').shown.value
   return (
      <CardShell
         cardId={styleId}
         isOpen={isOpen}
         isChanged={isStyleChanged(styles, styleId)}
         name={name}
         sample={<StyleSample styles={shown} styleId={styleId} />}
         value={`${followedPoints(size)} pt`}
         onToggle={onToggle}
         menu={menu}
         nameField={nameField}
      >
         <StyleEditor styleId={styleId} />
      </CardShell>
   )
}
