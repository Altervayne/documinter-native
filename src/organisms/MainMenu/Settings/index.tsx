/*
 * The Settings section of the Main menu: a full page, a search in its strip, six categories in a list at the left
 * and the chosen category's rows beside it. Nothing here keeps a setting of its own: each control reads and writes
 * the same stored choice (or the same App state) as the menu it used to live in, so the View menu's Rulers and the
 * Rulers switch here are two views of one value. Opens on General, or on the category another place asked for (the
 * Binder switcher's Manage Binders opens Binders).
 *
 * A search runs over every category at once, in both languages (settingsIndex): the page then lists the rows that
 * matched under their category, the category list counts the hits, and a category without one dims but stays
 * clickable. Clicking a category leaves the search.
 */

// -- React Imports --
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'

// -- Icon Imports --
import { FilePlus, Globe, Keyboard, Library, Palette, PencilRuler, Power } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'
import { useNativeBinderControls } from '../../../contexts/NativeBinderContext'

// -- Utils Imports --
import { clsx } from '../../../lib/clsx'
import { selectedIconClassName, selectedRowClassName } from '../../../lib/selectedRow'

// -- Component Imports --
import { SectionContent, SectionStrip, StripSearch } from '../SectionParts'
import { AppearanceCategory } from './AppearanceCategory'
import { BindersCategory } from './BindersCategory'
import { EditingCategory } from './EditingCategory'
import { GeneralCategory } from './GeneralCategory'
import { LaunchCategory } from './LaunchCategory'
import { NewDocumentsCategory } from './NewDocumentsCategory'
import { ShortcutsCategory } from './ShortcutsCategory'
import { SHOW_ALL, type SettingsFilter } from './settingsFilter'
import { SETTINGS_CATEGORIES, hitsByCategory, searchSettings, type SettingsCategoryId, type SettingsRowId } from './settingsIndex'

// -- Type Imports --
import type { T } from '../../../lib/i18n'

// #########
// # TYPES #
// #########

type AppTheme = 'light' | 'dark'

/** What App holds that Settings shows: the chrome theme and the three view settings the View menu toggles. The
 *  language and the unit come from their contexts; every other setting is a stored choice read where it is drawn. */
export interface SettingsSectionProps {
   category:                    SettingsCategoryId
   onCategoryChange:            (category: SettingsCategoryId) => void
   theme:                       AppTheme
   onThemeChange:               (theme: AppTheme) => void
   showRulers:                  boolean
   onShowRulersChange:          (shown: boolean) => void
   showGuides:                  boolean
   onShowGuidesChange:          (shown: boolean) => void
   highlightDataFields:         boolean
   onHighlightDataFieldsChange: (shown: boolean) => void
}

// #############
// # CONSTANTS #
// #############

const CATEGORY_ICONS: Record<SettingsCategoryId, ReactNode> = {
   general:    <Globe size={15} />,
   appearance: <Palette size={15} />,
   editing:    <PencilRuler size={15} />,
   shortcuts:  <Keyboard size={15} />,
   newExport:  <FilePlus size={15} />,
   launch:     <Power size={15} />,
   binders:    <Library size={15} />,
}

// ###########
// # HELPERS #
// ###########

/** The label above a category's matches: its name, and for App colors rows alone the group they belong to. */
function resultLabel(category: SettingsCategoryId, rowIds: ReadonlySet<SettingsRowId>, t: T): string {
   const name = t[SETTINGS_CATEGORIES.find(candidate => candidate.id === category)!.labelKey]
   const onlyColors = category === 'appearance' && [...rowIds].every(id => id.startsWith('colors'))
   return onlyColors ? `${name}, ${t.appColorsTitle}` : name
}

// #############
// # COMPONENT #
// #############

export function SettingsSection(props: SettingsSectionProps) {
   const { t } = useLang()
   const native = useNativeBinderControls() !== null
   const [query, setQuery] = useState('')
   const searchRef = useRef<HTMLInputElement>(null)

   // Ctrl+F is the page's search, not the webview's find.
   useEffect(() => {
      function handleKeyDown(event: KeyboardEvent): void {
         if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'f') return
         if (document.querySelector('[aria-modal="true"]') !== null) return
         event.preventDefault()
         searchRef.current?.focus()
         searchRef.current?.select()
      }
      window.addEventListener('keydown', handleKeyDown)
      return () => window.removeEventListener('keydown', handleKeyDown)
   }, [])

   const categories = SETTINGS_CATEGORIES.filter(category => category.nativeOnly !== true || native)
   const current = categories.find(category => category.id === props.category) ?? categories[0]
   const searching = query.trim() !== ''
   const matches = searchSettings(query, { native })
   const hits = hitsByCategory(matches)
   // The shortcut cards stand in two columns, which need more than the usual column.
   const wide = !searching && current.id === 'shortcuts'

   function chooseCategory(category: SettingsCategoryId): void {
      setQuery('')
      props.onCategoryChange(category)
   }

   function renderCategory(category: SettingsCategoryId, filter: SettingsFilter): ReactNode {
      switch (category) {
         case 'general':    return <GeneralCategory filter={filter} />
         case 'appearance': return <AppearanceCategory filter={filter} theme={props.theme} onThemeChange={props.onThemeChange} />
         case 'editing':
            return (
               <EditingCategory
                  filter={filter}
                  showRulers={props.showRulers}
                  onShowRulersChange={props.onShowRulersChange}
                  showGuides={props.showGuides}
                  onShowGuidesChange={props.onShowGuidesChange}
                  highlightDataFields={props.highlightDataFields}
                  onHighlightDataFieldsChange={props.onHighlightDataFieldsChange}
               />
            )
         case 'shortcuts':  return <ShortcutsCategory filter={filter} />
         case 'newExport':  return <NewDocumentsCategory filter={filter} />
         case 'launch':     return <LaunchCategory filter={filter} />
         case 'binders':    return <BindersCategory filter={filter} />
      }
   }

   // The categories that hold a match, in the order of their best match.
   const resultCategories: SettingsCategoryId[] = []
   for (const match of matches) {
      if (!resultCategories.includes(match.entry.category)) resultCategories.push(match.entry.category)
   }

   return (
      <>
         <SectionStrip>
            <StripSearch value={query} onChange={setQuery} placeholder={t.searchSettings} inputRef={searchRef} shortcutHint="Ctrl+F" />
         </SectionStrip>
         <div data-settings="" className="flex min-h-0 flex-1">
            <nav aria-label={t.settings} className="w-[232px] shrink-0 overflow-y-auto border-r border-border bg-dialog-side py-2">
               {categories.map(category => {
                  const on = !searching && category.id === current.id
                  const empty = searching && hits[category.id] === 0
                  return (
                     <button
                        key={category.id}
                        type="button"
                        data-settings-category={category.id}
                        aria-current={on ? 'page' : undefined}
                        onClick={() => chooseCategory(category.id)}
                        className={clsx(
                           'mx-2 my-px flex min-h-8 w-[calc(100%-16px)] items-center gap-[9px] rounded-md px-2.5 py-[7px] text-left text-[13px] leading-[1.3] cursor-pointer transition-colors',
                           on ? undefined : 'font-medium',
                           selectedRowClassName(on, { bar: true }),
                           empty ? 'text-faint' : 'text-text',
                        )}
                     >
                        <span className={clsx('flex shrink-0', selectedIconClassName(on, empty ? 'text-faint' : 'text-muted'))}>{CATEGORY_ICONS[category.id]}</span>
                        <span className="min-w-0">{t[category.labelKey]}</span>
                        {searching && hits[category.id] > 0 && (
                           <span data-settings-hits={category.id} className="ml-auto shrink-0 text-[11px] leading-none font-semibold text-accent-text">{hits[category.id]}</span>
                        )}
                     </button>
                  )
               })}
            </nav>
            <SectionContent>
               <div className={clsx('flex flex-col gap-3.5', wide ? 'max-w-none' : 'max-w-[760px]')}>
                  {searching ? (
                     matches.length === 0 ? (
                        <p data-settings-no-match="" className="text-[13px] text-muted">{t.settingsNoMatch}</p>
                     ) : (
                        <>
                           <p data-settings-results="" className="text-[12.5px] text-muted">
                              {(matches.length === 1 ? t.settingsResultsOne : t.settingsResults)
                                 .replace('{count}', String(matches.length))
                                 .replace('{query}', () => query.trim())}
                           </p>
                           {resultCategories.map(category => {
                              const ids = new Set(matches.filter(match => match.entry.category === category).map(match => match.entry.id))
                              return (
                                 <div key={category} data-settings-result={category} className="flex flex-col gap-2">
                                    <div className="px-0.5 text-[11px] leading-none font-semibold uppercase tracking-[.06em] text-muted">
                                       {resultLabel(category, ids, t)}
                                    </div>
                                    {renderCategory(category, { ids, query })}
                                 </div>
                              )
                           })}
                        </>
                     )
                  ) : (
                     <>
                        <h2 className="text-lg leading-[1.2] font-semibold text-text">{t[current.labelKey]}</h2>
                        {renderCategory(current.id, SHOW_ALL)}
                     </>
                  )}
               </div>
            </SectionContent>
         </div>
      </>
   )
}
