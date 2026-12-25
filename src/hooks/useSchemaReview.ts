// -- React Imports --
import { useEffect, useEffectEvent, useState, useSyncExternalStore } from 'react'

// -- Context Imports --
import { useBinderBackend } from '../contexts/BinderBackendContext'

// -- Utils Imports --
import { createSchemaReview } from '../lib/schemaReview'

// -- Type Imports --
import type { ReviewSnapshot, ReviewTabs, SchemaReview } from '../lib/schemaReview'

interface SchemaReviewSource {
   /** Constant while the review shows. */
   schemaId:  string
   firstKey:  string | null
   tabs:      ReviewTabs
   /** A schema file was written: an editor holding it reads it again. */
   onWritten: () => void
}

/** The review of one schema's documents, read while it shows. Another schema's needs a component of its own. */
export function useSchemaReview({ schemaId, firstKey, tabs, onWritten }: SchemaReviewSource): { review: SchemaReview; shown: ReviewSnapshot } {
   const backend = useBinderBackend()
   const [review] = useState(() => createSchemaReview({ backend, tabs, schemaId, firstKey }))
   const tellWritten = useEffectEvent(onWritten)
   useEffect(() => review.start(() => tellWritten()), [review])
   return { review, shown: useSyncExternalStore(review.subscribe, review.getSnapshot) }
}
