/*
 * The Schemas section of the Main menu: the library, the schema that is open in its place, or the review of the documents
 * behind a schema, over either. Which one is open is held by App, so coming back shows the section as it was left.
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
import { SchemaReview } from '../../SchemaReview'
import { useSectionVerbs, type SectionVerbsRef } from '../sectionVerbs'
import { SchemaLibraryView } from './SchemaLibraryView'

// -- Type Imports --
import type { SchemaRecord } from '../../../lib/schemaRecord'
import type { ReviewTabs } from '../../../lib/schemaReview'
import type { SchemaSession } from '../../../lib/schemaSession'

export interface OpenReview {
   schemaId: string
   /** The document it opens on. */
   target:   string | null
}

interface SchemasSectionProps {
   session:         SchemaSession
   review:          OpenReview | null
   reviewTabs:      ReviewTabs
   onReview:        (review: OpenReview | null) => void
   onGoToTab:       (tabKey: string) => void
   /** A schema's file was written by something else than its editor. */
   onSchemaWritten: () => void
   /** Bumped when the Binder changes behind the page's back (a Tin import). */
   refreshToken:    number
   verbsRef:        SectionVerbsRef
}

export function SchemasSection({ session, review, reviewTabs, onReview, onGoToTab, onSchemaWritten, refreshToken, verbsRef }: SchemasSectionProps) {
   const { t } = useLang()
   const open = useOpenSchema(session)
   // Read again when a schema or a review opens or closes: the library shows what they left.
   const library = useSchemaLibrary(`${refreshToken} ${open?.record.id ?? ''} ${review?.schemaId ?? ''}`)
   const readJson = useSchemaJson(session)

   useSectionVerbs(verbsRef, { newSchema: () => void session.openNew() })

   async function openSchema(schema: Pick<SchemaRecord, 'id' | 'name'>): Promise<void> {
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

   function openReviewed(id: string): void {
      onReview(null)
      if (open?.record.id !== id) void openSchema({ id, name: library.schemas.find(schema => schema.id === id)?.name ?? '' })
   }

   async function leaveReview(): Promise<void> {
      if (open !== null) await session.close()
      onReview(null)
   }

   if (review !== null) {
      return (
         <div data-schemas-page="" className="flex min-h-0 flex-1 flex-col">
            <SchemaReview
               key={`${review.schemaId} ${review.target ?? ''}`}
               schemaId={review.schemaId}
               target={review.target}
               tabs={reviewTabs}
               onWritten={onSchemaWritten}
               onGoToTab={onGoToTab}
               onLeave={() => void leaveReview()}
               onOpenSchema={() => openReviewed(review.schemaId)}
            />
         </div>
      )
   }

   return (
      <div data-schemas-page="" className="flex min-h-0 flex-1 flex-col">
         {open === null ? (
            <SchemaLibraryView library={library} onOpen={schema => void openSchema(schema)} onNew={() => void session.openNew()} onReadJson={() => void readJson(true)} onReview={schema => onReview({ schemaId: schema.id, target: null })} />
         ) : (
            <SchemaEditor
               key={open.record.id}
               session={session}
               open={open}
               followers={library.followers.get(open.record.id) ?? []}
               isNameTaken={name => library.isNameTaken(name, open.record.id)}
               onReadJson={() => void readJson(false)}
               onReview={() => onReview({ schemaId: open.record.id, target: null })}
            />
         )}
      </div>
   )
}
