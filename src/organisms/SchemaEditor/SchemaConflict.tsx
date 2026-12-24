// -- Molecule Imports --
import { DiskConflictDialog } from '../../molecules/DiskConflictDialog'

// -- Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useOpenSchema } from '../../hooks/useSchemaDraft'

// -- Type Imports --
import type { SchemaSession } from '../../lib/schemaSession'

/** The question when the open schema was changed on disk under edits that are not saved. It stands wherever the app is,
 *  since leaving the page is one of the moments that finds it out. */
export function SchemaConflict({ session }: { session: SchemaSession }) {
   const { t } = useLang()
   const open = useOpenSchema(session)
   if (open === null || open.conflict === null) return null
   return (
      <DiskConflictDialog
         title={open.record.name === '' ? t.schemaNew : open.record.name}
         words={{ body: t.schemaConflictText, keepMine: t.schemaConflictKeep, loadDisk: t.schemaConflictTake }}
         onKeepMine={() => void session.keepMine()}
         onLoadDisk={session.takeDisk}
      />
   )
}
