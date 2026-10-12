/*
 * Native-only. Opens the Binder the lifecycle hook picked as a filesystem backend and provides it to <App/>, or
 * shows Welcome when none is open. A switch remounts the subtree by Binder path so tabs and transient state reset.
 * The Binder list inside the app (the switcher, Manage Binders) reads the same controls, so the host stays the one
 * owner of every change to the known Binders.
 */

// -- Component Imports --
import App from '../App'
import { WelcomeFrame } from './Welcome'

// -- Context Imports --
import { ToastProvider } from '../contexts/ToastContext'
import { BinderBackendProvider } from '../contexts/BinderBackendContext'
import { NativeBinderProvider, type NativeBinderControls } from '../contexts/NativeBinderContext'

// -- Hook Imports --
import { useNativeBinder } from '../hooks/useNativeBinder'

// -- Utils Imports --
import { binderNameFromPath } from '../lib/native/binderRegistry'

/** Renders <App/> under the filesystem backend once a Binder is open (keyed by path so a switch remounts
 *  it), otherwise the Welcome frame. */
export function NativeBinderHost() {
   const binder = useNativeBinder()

   if (binder.phase === 'open' && binder.backend !== null && binder.activePath !== null) {
      // activeName falls back to the folder name for a fresh open.
      const activeName = binder.known.find(entry => entry.path === binder.activePath)?.name
         ?? binderNameFromPath(binder.activePath)
      const controls: NativeBinderControls = {
         activePath:   binder.activePath,
         activeName,
         known:        binder.known,
         missingPaths: binder.missingPaths,
         busy:         binder.busy,
         error:        binder.error,
         switchBinder:   binder.switchBinder,
         openBinder:     binder.openBinder,
         createBinder:   binder.createBinder,
         deleteBinder:   binder.deleteBinder,
         renameBinder:   binder.renameBinder,
         removeBinder:   binder.removeBinder,
         locateBinder:   binder.locateBinder,
         refreshBinders: binder.refreshBinders,
         registerSwitchFlush: binder.registerSwitchFlush,
         pendingLaunchOpen:   binder.pendingLaunchOpen,
         consumeLaunchOpen:   binder.consumeLaunchOpen,
      }
      return (
         <BinderBackendProvider key={binder.activePath} backend={binder.backend}>
            <NativeBinderProvider value={controls}>
               <ToastProvider>
                  <App />
               </ToastProvider>
            </NativeBinderProvider>
         </BinderBackendProvider>
      )
   }

   return <WelcomeFrame binder={binder} />
}
