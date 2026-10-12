import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// These package styles must load BEFORE index.css so the `.pqc-root` / `.paw-window` theme overrides
// in index.css win over the packages' own defaults.
import 'react-piqua-color/style.css'
import 'react-pop-a-window/styles.css'
import './index.css'
import { NativeBinderHost } from './organisms/NativeBinderHost'
import { RootBoundary } from './organisms/errors/RootBoundary'
import { installGlobalErrorCapture, rootErrorCaptureOptions, startErrorLogPersistence } from './lib/errors'
import { bootAppPalette } from './lib/palette'

// The error channel listens before anything renders, so a failure during startup is still logged.
installGlobalErrorCapture()
void startErrorLogPersistence()

// The app palette and its band mode go on before the first paint (after index.css, imported above), so Welcome,
// the app and the crash screens never flash the default colors.
bootAppPalette()

// Native-only: NativeBinderHost owns the active-Binder state and provides the filesystem backend itself
// (its own ToastProvider + App). There is no browser build; the app runs inside the Tauri shell. The root
// boundary is the last line: a crash anywhere above every surface boundary ends on its fallback, never on a
// blank window.
createRoot(document.getElementById('root')!, rootErrorCaptureOptions()).render(
   <StrictMode>
      <RootBoundary>
         <NativeBinderHost />
      </RootBoundary>
   </StrictMode>,
)
