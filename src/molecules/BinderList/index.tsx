/*
 * The Binder list: one row per known Binder, on Welcome and in Settings, Binders. A row opens its Binder;
 * its menu renames it, removes it from the list (the folder stays on disk) or deletes it, apart and behind the
 * typed confirmation. A Binder whose folder is gone stays listed with Locate... until it is found or removed.
 * Every change goes through the controls: the host owns the list.
 */

// -- React Imports --
import { useState } from 'react'

// -- Icon Imports --
import { FolderOpen, Library, ListMinus, Pencil, Trash2 } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { ContextMenu, type ContextMenuEntry } from '../ContextMenu'
import { DeleteBinderDialog } from '../DeleteBinderDialog'
import { BinderRow } from './BinderRow'
import { BinderRenameRow } from './BinderRenameRow'

// -- Type Imports --
import type { BinderListControls } from '../../contexts/NativeBinderContext'
import type { KnownBinder } from '../../lib/native/binderRegistry'

interface BinderListProps {
   controls:        BinderListControls
   /** The rows to show, already filtered by the search. */
   entries:         KnownBinder[]
   query:           string
   highlightedPath: string | null
   /** The Settings page's rows (see BinderRow). */
   look?:           'list' | 'settings'
}

export function BinderList({ controls, entries, query, highlightedPath, look = 'list' }: BinderListProps) {
   const { t } = useLang()
   const [menu, setMenu] = useState<{ path: string; position: { x: number; y: number } } | null>(null)
   const [renamingPath, setRenamingPath] = useState<string | null>(null)
   const [deleteTarget, setDeleteTarget] = useState<KnownBinder | null>(null)

   const menuEntry = menu === null ? undefined : controls.known.find(entry => entry.path === menu.path)

   const menuEntries = (entry: KnownBinder): ContextMenuEntry[] => {
      const isActive = entry.path === controls.activePath
      const isMissing = controls.missingPaths.includes(entry.path)
      return [
         { type: 'title', label: entry.name, icon: <Library size={13} /> },
         {
            label:    t.openBinder,
            icon:     <FolderOpen size={13} />,
            disabled: isActive || isMissing || controls.busy,
            onSelect: () => { void controls.switchBinder(entry.path) },
         },
         { label: t.binderRename, icon: <Pencil size={13} />, onSelect: () => setRenamingPath(entry.path) },
         { type: 'separator' },
         {
            label:    t.binderRemoveFromList,
            icon:     <ListMinus size={13} />,
            disabled: isActive,
            title:    isActive ? t.binderRemoveOpen : undefined,
            onSelect: () => controls.removeBinder(entry.path),
         },
         { type: 'note', label: t.binderRemoveHint },
         { type: 'separator' },
         {
            label:    `${t.deleteBinderAction}...`,
            icon:     <Trash2 size={13} />,
            danger:   true,
            disabled: isMissing || controls.busy,
            onSelect: () => setDeleteTarget(entry),
         },
      ]
   }

   if (entries.length === 0) {
      return (
         <div className="rounded-lg border border-border bg-sheet px-4 py-6 text-center text-[13px] text-muted">
            {t.welcomeNoMatch.replace('{query}', query.trim())}
         </div>
      )
   }

   return (
      <>
         <div className="flex flex-col overflow-hidden rounded-lg border border-border bg-sheet">
            {entries.map(entry => entry.path === renamingPath ? (
               <BinderRenameRow
                  key={entry.path}
                  entry={entry}
                  onCommit={name => { controls.renameBinder(entry.path, name); setRenamingPath(null) }}
                  onCancel={() => setRenamingPath(null)}
               />
            ) : (
               <BinderRow
                  key={entry.path}
                  entry={entry}
                  query={query}
                  isActive={entry.path === controls.activePath}
                  isMissing={controls.missingPaths.includes(entry.path)}
                  isHighlighted={entry.path === highlightedPath}
                  busy={controls.busy}
                  menuOpen={menu?.path === entry.path}
                  look={look}
                  onRename={() => setRenamingPath(entry.path)}
                  onOpen={() => { void controls.switchBinder(entry.path) }}
                  onLocate={() => { void controls.locateBinder(entry.path) }}
                  onMenu={position => setMenu({ path: entry.path, position })}
               />
            ))}
         </div>

         {menu !== null && menuEntry !== undefined && (
            <ContextMenu position={menu.position} entries={menuEntries(menuEntry)} onClose={() => setMenu(null)} className="w-64" />
         )}

         {deleteTarget !== null && (
            <DeleteBinderDialog
               binderName={deleteTarget.name}
               binderPath={deleteTarget.path}
               busy={controls.busy}
               onConfirm={() => { void controls.deleteBinder(deleteTarget.path); setDeleteTarget(null) }}
               onCancel={() => setDeleteTarget(null)}
            />
         )}
      </>
   )
}
