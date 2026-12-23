// -- Context / Lib Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditingActions, useTypstPress, useTypstShownStyles, useTypstStyles } from '../../contexts/TypstEditingContext'
import { DEFAULT_DOC_ACCENT } from '../../lib/documentTemplate'
import { ACCENT_TARGET } from '../../lib/typst/model/propertyBindings'
import { setAccent } from '../../lib/typst/model/styleOperations'
import { TYPST_ACCENT_UNDO_KIND } from '../../lib/typst/model/undoKinds'
import { documentAccent } from '../../lib/typst/styles/accent'

// -- Component Imports --
import { BindingHost } from '../TypstBlockPanel/BindableField'
import { CardShell } from './StyleCard'
import { ColorControl } from './StyleControls'

// -- Type Imports --
import type { ReactNode } from 'react'
import type { FieldBinding } from '../../molecules/TypstInspectorField'
import type { TypstDocument } from '../../lib/typst/model/types'
import type { EditedField } from './styleEdits'

/** The document's accent: the color of its links and of every style set to Accent. Read from the data, its row shows the
 *  active sample's. */
export function AccentCard({ isOpen, onToggle }: { isOpen: boolean; onToggle: () => void }) {
   const { t } = useLang()
   const styles = useTypstStyles()
   const { commit } = useTypstEditingActions()
   const press = useTypstPress()
   const accent = documentAccent(useTypstShownStyles())
   const isBound = styles.from?.accent !== undefined
   const isSet = styles.accent !== undefined
   const write = (color: string | undefined): void => {
      commit(TYPST_ACCENT_UNDO_KIND, document => setAccent(document, color), { coalesce: false })
   }
   const field: EditedField<string> = {
      name:    'accent',
      shown:   { value: documentAccent(styles), source: isSet ? 'set' : 'default' },
      follows: { value: DEFAULT_DOC_ACCENT, source: 'default' },
      set:     write,
      reset:   () => write(undefined),
   }
   // What the binding reads of the document, without its content: an edit of the page never renders this card.
   const source: TypstDocument = { styles, masters: [], flow: [], assets: {}, ...(press === undefined ? {} : { press }) }
   const control = (binding?: FieldBinding): ReactNode => (
      <ColorControl field={field} styles={styles} label={isBound ? t.accent : undefined} isAccentItself binding={binding} />
   )
   return (
      <CardShell
         cardId="accent"
         isOpen={isOpen}
         isChanged={isSet}
         isFromData={isBound}
         name={t.accent}
         sample={(
            <span className="flex h-[30px] min-w-0 flex-1 items-center gap-2 pl-1 text-xs font-semibold text-text">
               <span className="style-accent-square h-[22px] w-[22px] rounded-md" style={{ background: accent }} />
               <span className="truncate">{t.accent}</span>
            </span>
         )}
         value={accent}
         onToggle={onToggle}
      >
         <span className="text-[11px] leading-[15px] text-muted">{t.typstStyleUsesAccent}</span>
         {isBound || (press?.fields ?? []).length > 0 ? (
            <BindingHost target={ACCENT_TARGET} document={source} copy={null} request={null} fallbackLabel={t.typstFallbackAccent} tagsFallback>{control}</BindingHost>
         ) : control()}
      </CardShell>
   )
}
