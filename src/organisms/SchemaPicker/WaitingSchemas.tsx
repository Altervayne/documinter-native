// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { TextLink } from '../SchemaEditor/TextLink'
import { Sentence } from './Sentence'

// -- Type Imports --
import type { SchemaRecord } from '../../lib/schemaRecord'

interface WaitingSchemasProps {
   schemas: readonly SchemaRecord[]
   onOpen:  (id: string, name: string) => void
}

/** The schemas no document can take yet, named rather than missing without a word. */
export function WaitingSchemas({ schemas, onOpen }: WaitingSchemasProps) {
   const { t } = useLang()
   return schemas.map(schema => {
      const name = schema.name === '' ? t.schemaNew : schema.name
      return (
         <p key={schema.id} data-schema-waiting={schema.id} className="px-2 pt-2.5 text-xs leading-[17px] text-muted">
            <Sentence text={t.schemaPickWaiting} parts={{ name: <b className="font-semibold">{name}</b> }} />{' '}
            <TextLink label={t.schemaPickOpenIt} onClick={() => onOpen(schema.id, name)} />
         </p>
      )
   })
}
