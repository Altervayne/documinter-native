/*
 * The full Binders screen: the list of every known Binder with its search (from a long enough list), opening an
 * existing Binder, creating a new one, what a Binder is, and what opens at launch. Welcome shows it once a Binder
 * is known; Settings, Binders shows the list and the two ways to add one while a Binder is open (what opens at launch
 * is its own setting there).
 */

// -- React Imports --
import { useState, type KeyboardEvent } from 'react'

// -- Icon Imports --
import { ArrowLeft, CircleHelp, FolderOpen, Plus } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

// -- Component Imports --
import { Button } from '../atoms/Button'
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'
import { BinderList } from '../molecules/BinderList'
import { BinderSearchField } from '../molecules/BinderList/BinderSearchField'
import { CreateBinderForm } from '../molecules/CreateBinderForm'

// -- Utils Imports --
import { BINDER_SEARCH_THRESHOLD, filterBinders, stepHighlight } from '../lib/native/binderSearch'
import { binderErrorText } from '../lib/native/binderFlowError'
import { readBinderLaunch, writeBinderLaunch, type BinderLaunch } from '../lib/appSettings'

// -- Type Imports --
import type { BinderListControls } from '../contexts/NativeBinderContext'
import type { KnownBinder } from '../lib/native/binderRegistry'

interface BinderManagerProps {
   controls:     BinderListControls
   pickFolder:   () => Promise<string | null>
   /** The "Binders" heading; a page titled with it leaves it out. */
   showHeading?: boolean
   /** `settings` is the Settings page: the buttons stand under the list, and the explanation and the launch choice,
    *  which have their own place there, are left out. */
   look?:        'screen' | 'settings'
}

export function BinderManager({ controls, pickFolder, showHeading = true, look = 'screen' }: BinderManagerProps) {
   const { t } = useLang()
   const [creating, setCreating] = useState(false)
   const [query, setQuery] = useState('')
   const [highlight, setHighlight] = useState(-1)
   const [explained, setExplained] = useState(false)
   const [launch, setLaunch] = useState<BinderLaunch>(readBinderLaunch)

   const searchable = controls.known.length >= BINDER_SEARCH_THRESHOLD
   const activeQuery = searchable ? query : ''
   const entries = filterBinders(controls.known, activeQuery)
   // While searching, the first match is the one Enter opens.
   const highlightIndex = Math.min(highlight === -1 && activeQuery.trim() !== '' ? 0 : highlight, entries.length - 1)

   const activate = (entry: KnownBinder): void => {
      if (controls.busy) return
      if (controls.missingPaths.includes(entry.path)) void controls.locateBinder(entry.path)
      else if (entry.path !== controls.activePath) void controls.switchBinder(entry.path)
   }

   const handleSearchKey = (event: KeyboardEvent<HTMLInputElement>): void => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
         event.preventDefault()
         setHighlight(stepHighlight(highlightIndex, entries.length, event.key === 'ArrowDown' ? 1 : -1))
         return
      }
      if (event.key === 'Enter' && highlightIndex >= 0) {
         event.preventDefault()
         activate(entries[highlightIndex])
      }
   }

   const handleLaunchChange = (value: BinderLaunch): void => {
      setLaunch(value)
      writeBinderLaunch(value)
   }

   const error = controls.error === null ? null : binderErrorText(controls.error, t)
   const inSettings = look === 'settings'

   if (creating) {
      return (
         <div className="flex flex-col gap-4" data-binder-manager="create">
            <button
               type="button"
               onClick={() => setCreating(false)}
               className="flex items-center gap-1 self-start text-xs text-muted transition-colors hover:text-text cursor-pointer"
            >
               <ArrowLeft size={12} /> {t.binderMenuCancel}
            </button>
            <h2 className="text-base font-semibold text-text">{t.welcomeCreateTitle}</h2>
            <CreateBinderForm busy={controls.busy} pickFolder={pickFolder} onCreate={(name, parent) => void controls.createBinder(name, parent)} autoFocus />
            {error !== null && <p role="alert" className="text-sm text-red">{error}</p>}
         </div>
      )
   }

   return (
      <div className="flex flex-col gap-4" data-binder-manager="list">
         {!inSettings && (
            <div className="flex items-center gap-2.5">
               {showHeading && <h2 className="flex-1 text-base font-semibold text-text">{t.welcomeBinders}</h2>}
               {!showHeading && <span className="flex-1" />}
               <Button size="sm" onClick={() => void controls.openBinder()} disabled={controls.busy}>
                  <FolderOpen size={13} />
                  {t.welcomeOpenShort}
               </Button>
               <Button size="sm" variant="primary" onClick={() => setCreating(true)} disabled={controls.busy}>
                  <Plus size={13} />
                  {t.welcomeNew}
               </Button>
            </div>
         )}

         {searchable && (
            <BinderSearchField
               value={query}
               onChange={value => { setQuery(value); setHighlight(-1) }}
               onKeyDown={handleSearchKey}
               placeholder={t.welcomeSearch}
            />
         )}

         <BinderList
            controls={controls}
            entries={entries}
            query={activeQuery}
            highlightedPath={highlightIndex >= 0 ? entries[highlightIndex].path : null}
            look={inSettings ? 'settings' : 'list'}
         />

         {error !== null && <p role="alert" className="text-sm text-red">{error}</p>}

         {inSettings && (
            <div className="flex gap-2">
               <Button size="sm" onClick={() => setCreating(true)} disabled={controls.busy}>
                  <Plus size={13} />
                  {t.binderMenuCreate}
               </Button>
               <Button size="sm" onClick={() => void controls.openBinder()} disabled={controls.busy}>
                  <FolderOpen size={13} />
                  {t.binderMenuOpen}
               </Button>
            </div>
         )}

         {!inSettings && (
            <div className="flex flex-wrap items-center gap-3">
               <button
                  type="button"
                  onClick={() => setExplained(shown => !shown)}
                  aria-expanded={explained}
                  className="flex items-center gap-1.5 text-[12.5px] text-accent-text hover:underline cursor-pointer"
               >
                  <CircleHelp size={13} />
                  {t.welcomeWhatIs}
               </button>
               <span className="flex-1" />
               <span className="flex items-center gap-2.5 text-xs text-muted" data-binder-launch="">
                  {t.welcomeAtLaunch}
                  <SegmentedIconToggle<BinderLaunch>
                     ariaLabel={t.welcomeAtLaunch}
                     value={launch}
                     onChange={handleLaunchChange}
                     options={[
                        { value: 'last', label: t.welcomeReopenLast },
                        { value: 'list', label: t.welcomeShowList },
                     ]}
                  />
               </span>
            </div>
         )}

         {!inSettings && explained && (
            <div className="rounded-lg border border-border bg-raised px-4 py-3.5 text-[12.5px] leading-relaxed text-muted shadow-lg" data-binder-explained="">
               <b className="mb-1 block text-[13px] text-text">{t.welcomeFirstTitle}</b>
               {t.welcomeFirstBody}
            </div>
         )}
      </div>
   )
}
