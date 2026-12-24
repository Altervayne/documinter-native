/*
 * The Schemas section of the Main menu: the library, or the schema that is open in its place. Which one is open is the
 * session's, held by App, so coming back to the section shows the schema it was left on.
 */

// -- Context / Hook Imports --
import { useLang } from '../../../contexts/LangContext'
import { useOpenSchema } from '../../../hooks/useSchemaDraft'
import { useSchemaJson } from '../../../hooks/useSchemaJson'
import { useSchemaLibrary } from '../../../hooks/useSchemaLibrary'

// -- Utils Imports --
import { fillShown, reportError } from '../../../lib/errors'

// -- Component Imports --
import { SchemaEditor } from '../../SchemaEditor'
import { useSectionVerbs, type SectionVerbsRef } from '../sectionVerbs'
import { SchemaLibraryView } from './SchemaLibraryView'

// -- Type Imports --
import type { SchemaRecord } from '../../../lib/schemaRecord'
import type { SchemaSession } from '../../../lib/schemaSession'

interface SchemasSectionProps {
   session:      SchemaSession
   /** Bumped when the Binder changes behind the page's back (a Tin import). */
   refreshToken: number
   verbsRef:     SectionVerbsRef
}

export function SchemasSection({ session, refreshToken, verbsRef }: SchemasSectionProps) {
   const { t } = useLang()
   const open = useOpenSchema(session)
   // Read again when a schema opens or closes: the library shows what the editor left.
   const library = useSchemaLibrary(`${refreshToken} ${open?.record.id ?? ''}`)
   const readJson = useSchemaJson(session)

   useSectionVerbs(verbsRef, { newSchema: () => void session.openNew() })

   async function openSchema(schema: SchemaRecord): Promise<void> {
      const fail = (error: unknown): void => {
         reportError('schema.open', error, { target: 'schema' }, { shown: fillShown(t.schemaOpenFailed, { name: schema.name === '' ? t.schemaNew : schema.name }) })
         library.refresh()
      }
      try {
         if ((await session.open(schema.id)) === 'missing') fail(new Error('The schema is gone, or its file cannot be read'))
      } catch (error) {
         fail(error)
      }
   }

   return (
      <div data-schemas-page="" className="flex min-h-0 flex-1 flex-col">
         {open === null ? (
            <SchemaLibraryView library={library} onOpen={schema => void openSchema(schema)} onNew={() => void session.openNew()} onReadJson={() => void readJson(true)} />
         ) : (
            <SchemaEditor
               key={open.record.id}
               session={session}
               open={open}
               followers={library.followers.get(open.record.id) ?? []}
               isNameTaken={name => library.isNameTaken(name, open.record.id)}
               onReadJson={() => void readJson(false)}
            />
         )}
      </div>
   )
}
