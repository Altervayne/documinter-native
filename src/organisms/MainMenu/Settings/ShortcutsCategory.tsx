/*
 * Keyboard shortcuts: the registry as a read-only list. One card per group, each row an action (with a muted line
 * where it applies only somewhere) and its bindings as key caps, alternatives joined by "or". Unfiltered, the cards
 * stand in two columns; a search lists the matching rows in a single column and keeps each card's title.
 */

// -- React Imports --
import { Fragment } from 'react'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'
import { useNativeBinderControls } from '../../../contexts/NativeBinderContext'

// -- Utils Imports --
import { SHORTCUTS, SHORTCUT_GROUPS, type ShortcutDefinition, type ShortcutGroup, type ShortcutGroupId } from '../../../lib/shortcuts/shortcutRegistry'
import { chordText, keyCapsOf } from '../../../lib/shortcuts/shortcutText'

// -- Component Imports --
import { MarkedLabel, SettingsGroup } from './SettingsParts'
import { isShown, type SettingsFilter } from './settingsFilter'

// #########
// # TYPES #
// #########

interface ShortcutsCategoryProps {
   filter: SettingsFilter
}

// #############
// # CONSTANTS #
// #############

// Which of the two columns a group stands in, balancing their heights.
const COLUMN_OF: Record<ShortcutGroupId, 0 | 1> = { app: 0, page: 1, documint: 0, clipboard: 0, zoom: 0, guides: 1, sample: 1, binder: 0 }

// #########
// # PARTS #
// #########

function ShortcutRow({ definition, filter }: { definition: ShortcutDefinition; filter: SettingsFilter }) {
   const { t } = useLang()
   return (
      <div data-setting-id={`shortcut:${definition.id}`} className="flex min-h-10 items-center gap-3 px-3.5 py-2">
         <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
            <span className="text-[13px] leading-[1.3] text-text"><MarkedLabel text={t[definition.actionKey]} query={filter.query} /></span>
            {definition.hintKey !== undefined && (
               <span className="text-xs leading-[1.4] text-muted"><MarkedLabel text={t[definition.hintKey]} query={filter.query} /></span>
            )}
         </div>
         <div className="flex shrink-0 items-center gap-1.5">
            {definition.bindings.map((chord, index) => (
               <Fragment key={chordText(chord, t)}>
                  {index > 0 && <span className="text-[11px] text-faint">{t.shortcutOr}</span>}
                  <span className="inline-flex items-center gap-[3px]">
                     {keyCapsOf(chord, t).map(cap => (
                        <kbd key={cap} className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-b-2 border-border bg-control px-1.5 font-mono text-[11px] leading-none text-text">{cap}</kbd>
                     ))}
                  </span>
               </Fragment>
            ))}
         </div>
      </div>
   )
}

// #############
// # COMPONENT #
// #############

export function ShortcutsCategory({ filter }: ShortcutsCategoryProps) {
   const { t } = useLang()
   const native = useNativeBinderControls() !== null

   function rowsOf(group: ShortcutGroup): ShortcutDefinition[] {
      return SHORTCUTS.filter(definition => (
         definition.group === group.id
         && (definition.nativeOnly !== true || native)
         && isShown(filter, `shortcut:${definition.id}`)
      ))
   }

   function renderGroup(group: ShortcutGroup) {
      const rows = rowsOf(group)
      if (rows.length === 0) return null
      return (
         <div key={group.id} data-shortcut-group={group.id}>
            <SettingsGroup
               title={t[group.titleKey]}
               titleHint={group.hintKey === undefined ? undefined : t[group.hintKey]}
               keepTitle
               filter={filter}
            >
               {rows.map(definition => <ShortcutRow key={definition.id} definition={definition} filter={filter} />)}
            </SettingsGroup>
         </div>
      )
   }

   if (filter.ids !== null) {
      return <div className="flex flex-col gap-3.5">{SHORTCUT_GROUPS.map(renderGroup)}</div>
   }

   return (
      <>
         <p className="text-[12.5px] text-muted">{t.shortcutsIntro}</p>
         <div className="flex flex-col gap-3.5 min-[1180px]:flex-row min-[1180px]:items-start min-[1180px]:gap-5">
            {([0, 1] as const).map(column => (
               <div key={column} className="flex min-w-0 flex-1 flex-col gap-3.5">
                  {SHORTCUT_GROUPS.filter(group => COLUMN_OF[group.id] === column).map(renderGroup)}
               </div>
            ))}
         </div>
      </>
   )
}
