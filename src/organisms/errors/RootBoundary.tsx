/*
 * The root error boundary, around the whole app. When the app itself crashes, App's state is gone, so it
 * first writes a recovery copy of every open document with unsaved changes (from the mirror App keeps on
 * each commit) to the app's data folder, then shows the whole-app fallback saying where each document
 * stands. Outside the desktop shell there is nowhere to write, so nothing is promised.
 */

// -- React Imports --
import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'

// -- Util Imports --
import { claimRenderError, reportError } from '../../lib/errors'
import { isTauri } from '../../lib/platform'
import { translations, type Lang } from '../../lib/i18n'
import { mirroredDocuments } from '../../lib/recovery/recoveryMirror'
import { writeRecoveryCopies } from '../../lib/recovery/recoveryCopy'
import { writeNativeRecoveryCopy } from '../../lib/recovery/nativeRecoveryCopies'
import { readBinderRegistry } from '../../lib/native/binderRegistry'

// -- Component Imports --
import { AppFallback } from './AppFallback'

// -- Type Imports --
import type { ErrorEntry } from '../../lib/errors'
import type { MirroredDocument } from '../../lib/recovery/recoveryMirror'

// #############
// # CONSTANTS #
// #############

/** The longest the crash screen waits on the copies before it says what was not kept. */
const RECOVERY_WRITE_TIMEOUT_MS = 5000

// #########
// # TYPES #
// #########

interface RootBoundaryState {
   failed:    boolean
   entry:     ErrorEntry | null
   documents: readonly MirroredDocument[]
   kept:      ReadonlySet<string> | null
}

// #############
// # COMPONENT #
// #############

export class RootBoundary extends Component<{ children: ReactNode }, RootBoundaryState> {
   state: RootBoundaryState = { failed: false, entry: null, documents: [], kept: null }

   static getDerivedStateFromError(error: unknown): Partial<RootBoundaryState> {
      claimRenderError(error)
      return { failed: true }
   }

   componentDidCatch(error: unknown, errorInfo: ErrorInfo): void {
      const documents = mirroredDocuments()
      let lang: Lang = 'en'
      try {
         if (localStorage.getItem('documinter-lang') === 'fr') lang = 'fr'
      } catch { /* storage refused: the report keeps English words */ }
      const entry = reportError('render.root', error, { surface: 'app', tabCount: documents.length }, {
         source:         'render',
         componentStack: errorInfo.componentStack ?? undefined,
         shown:          translations[lang].appCrashTitle,
      })
      this.setState({ entry, documents, kept: null })
      if (!isTauri()) {
         this.setState({ kept: new Set() })
         return
      }
      void writeRecoveryCopies(documents, writeNativeRecoveryCopy, {
         now:        Date.now(),
         entryId:    entry.id,
         binderPath: readBinderRegistry().activePath,
         timeoutMs:  RECOVERY_WRITE_TIMEOUT_MS,
      }).then(kept => this.setState({ kept }))
   }

   render(): ReactNode {
      const { failed, entry, documents, kept } = this.state
      if (!failed) return this.props.children
      if (entry === null) return null
      return <AppFallback entry={entry} documents={documents} kept={kept} />
   }
}
