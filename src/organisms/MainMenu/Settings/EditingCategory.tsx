// -- Atom Imports --
import { Switch } from '../../../atoms/Switch'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Component Imports --
import { SettingsGroup, SettingsRow } from './SettingsParts'
import { isShown, type SettingsFilter } from './settingsFilter'

interface EditingCategoryProps {
   filter:                      SettingsFilter
   showRulers:                  boolean
   onShowRulersChange:          (shown: boolean) => void
   showGuides:                  boolean
   onShowGuidesChange:          (shown: boolean) => void
   highlightDataFields:         boolean
   onHighlightDataFieldsChange: (shown: boolean) => void
}

/** Editing: the three view settings, each the same switch as its View menu item. They are App's own state, so the
 *  page and the menu read and write one value; the toggles stay in View. */
export function EditingCategory(props: EditingCategoryProps) {
   const { t } = useLang()
   const { filter } = props
   if (!isShown(filter, 'rulers') && !isShown(filter, 'guides') && !isShown(filter, 'highlightDataFields')) return null

   return (
      <SettingsGroup filter={filter}>
         {isShown(filter, 'rulers') && (
            <SettingsRow id="rulers" label={t.typstViewRulers} hint={t.rulersHint} filter={filter}>
               <Switch checked={props.showRulers} onChange={props.onShowRulersChange} ariaLabel={t.typstViewRulers} />
            </SettingsRow>
         )}
         {isShown(filter, 'guides') && (
            <SettingsRow id="guides" label={t.typstViewGuides} hint={t.guidesHint} filter={filter}>
               <Switch checked={props.showGuides} onChange={props.onShowGuidesChange} ariaLabel={t.typstViewGuides} />
            </SettingsRow>
         )}
         {isShown(filter, 'highlightDataFields') && (
            <SettingsRow id="highlightDataFields" label={t.viewHighlightDataFields} hint={t.highlightHint} filter={filter}>
               <Switch checked={props.highlightDataFields} onChange={props.onHighlightDataFieldsChange} ariaLabel={t.viewHighlightDataFields} />
            </SettingsRow>
         )}
      </SettingsGroup>
   )
}
