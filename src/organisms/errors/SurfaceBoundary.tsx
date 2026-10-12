/*
 * The error boundary every surface sits in. A render failure inside it is reported once, under the surface's
 * own operation with the words the writer sees and React's component stack, and the surface is replaced by
 * the fallback its caller draws; the rest of the app keeps working. It resets only on its fallback's Reload
 * or when the active document changes, never on a timer or on content (a content key would remount the
 * surface on every keystroke, and an automatic reset would loop on a failure that repeats).
 *
 * A failure right after a Reload is told apart ("it stopped again"), so the fallback can say so and offer a
 * different way out.
 */

// -- React Imports --
import { Component } from 'react'
import type { ContextType, ErrorInfo, ReactNode } from 'react'

// -- Util Imports --
import { claimRenderError, reportError } from '../../lib/errors'

// -- Context Imports --
import { SurfaceRecoveryContext } from '../../contexts/SurfaceRecoveryContext'

// -- Type Imports --
import type { ErrorContext, ErrorEntry, ErrorOperation } from '../../lib/errors'

// #############
// # CONSTANTS #
// #############

/** A failure this soon after a Reload counts as the same failure coming straight back. */
export const CRASH_AGAIN_WINDOW_MS = 3000

// #########
// # TYPES #
// #########

/** What a fallback draws from: the reported entry, whether it came straight back after a Reload, and the
 *  Reload itself (remounts the surface). */
export interface SurfaceCrash {
   entry:        ErrorEntry
   crashedAgain: boolean
   reset:        () => void
}

interface SurfaceBoundaryProps {
   operation: ErrorOperation
   /** Where the surface is (surface, pane, panel); the document facts come from the app. */
   context:   ErrorContext
   /** The words the writer sees for this failure, in the app language, for the log. */
   shown?:    string
   /** A change of this key resets a crashed surface (the node a window edits). */
   resetKey?: string | number
   fallback:  (crash: SurfaceCrash) => ReactNode
   children:  ReactNode
}

interface SurfaceBoundaryState {
   failed:       boolean
   entry:        ErrorEntry | null
   crashedAgain: boolean
}

// #############
// # COMPONENT #
// #############

export class SurfaceBoundary extends Component<SurfaceBoundaryProps, SurfaceBoundaryState> {
   static contextType = SurfaceRecoveryContext
   declare context: ContextType<typeof SurfaceRecoveryContext>

   state: SurfaceBoundaryState = { failed: false, entry: null, crashedAgain: false }

   private lastResetAt: number | null = null
   private appResetKey: string | null = null

   static getDerivedStateFromError(error: unknown): Partial<SurfaceBoundaryState> {
      // Claimed before React hands the error to the root's own handler, which then leaves it to this report.
      claimRenderError(error)
      return { failed: true }
   }

   componentDidMount(): void {
      this.appResetKey = this.context?.resetKey ?? null
   }

   componentDidCatch(error: unknown, errorInfo: ErrorInfo): void {
      const { operation, context, shown } = this.props
      const crashedAgain = this.lastResetAt !== null && Date.now() - this.lastResetAt < CRASH_AGAIN_WINDOW_MS
      const entry = reportError(operation, error, { ...this.context?.errorContext, ...context }, {
         source:         'render',
         componentStack: errorInfo.componentStack ?? undefined,
         shown,
      })
      this.setState({ entry, crashedAgain })
   }

   componentDidUpdate(previousProps: SurfaceBoundaryProps): void {
      const appResetKey = this.context?.resetKey ?? null
      const appKeyChanged = appResetKey !== this.appResetKey
      this.appResetKey = appResetKey
      if (!this.state.failed) return
      if (appKeyChanged || previousProps.resetKey !== this.props.resetKey) {
         this.lastResetAt = null
         this.setState({ failed: false, entry: null, crashedAgain: false })
      }
   }

   private reset = (): void => {
      this.lastResetAt = Date.now()
      this.setState({ failed: false, entry: null, crashedAgain: false })
   }

   render(): ReactNode {
      const { failed, entry, crashedAgain } = this.state
      if (!failed) return this.props.children
      // Between the failure and its report (one commit) there is nothing to show yet.
      if (entry === null) return null
      return this.props.fallback({ entry, crashedAgain, reset: this.reset })
   }
}
