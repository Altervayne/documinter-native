// -- Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'

// -- Lib Imports --
import { lastKey } from '../../lib/typst/model/dataPath'
import { findNode } from '../../lib/typst/model/nodeIndex'
import { dataTypeLabel, placeName } from '../../lib/typst/press/dataLabels'
import { retypeMessage } from '../../lib/typst/press/fieldMoveText'

// -- Component Imports --
import { ConfirmDialog } from '../../molecules/ConfirmDialog'
import { CodeMessage } from './CodeMessage'

// -- Type Imports --
import type { RetypeConsequences } from '../../lib/typst/model/pressFieldRetype'
import type { DataFieldType, DataPath, NodeId } from '../../lib/typst/model/types'

interface RetypeDialogProps {
   path:         DataPath
   type:         DataFieldType
   /** What the change makes of the field when that is not a type (the "Same as" setting). */
   typeName?:    string
   consequences: RetypeConsequences
   onConfirm:    () => void
   onCancel:     () => void
}

/** Asks before a change of type that takes something with it, naming what goes, what stays and where. */
export function RetypeDialog({ path, type, typeName: namedAs, consequences, onConfirm, onCancel }: RetypeDialogProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const typeName = namedAs ?? dataTypeLabel(type, t)
   const placeNames = (nodeIds: readonly (NodeId | null)[]): string => [...new Set(nodeIds)]
      .map(nodeId => {
         if (nodeId === null) return t.accent
         const node = findNode(editing.document, nodeId)?.node
         return node === undefined ? '' : placeName(node, t)
      })
      .filter(name => name !== '')
      .join(', ')
   return (
      <ConfirmDialog
         title={t.typstDataRetypeTitle.replace('{name}', () => lastKey(path)).replace('{type}', () => typeName)}
         message={<CodeMessage message={retypeMessage(consequences, path, typeName, placeNames, t)} />}
         confirmLabel={t.typstDataRetypeConfirm}
         cancelLabel={t.binderUnsavedCancel}
         danger
         onConfirm={onConfirm}
         onCancel={onCancel}
      />
   )
}
