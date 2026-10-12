import { Toast } from './Toast'
import { ErrorToast } from '../molecules/errors/ErrorToast'
import { useToast } from '../contexts/ToastContext'

export function ToastContainer() {
   const { toasts, dismissToast, holdToast, pinToast } = useToast()
   if (toasts.length === 0) return null

   return (
      <div className="fixed bottom-6 right-6 z-[10002] flex flex-col gap-2 items-end pointer-events-none">
         {toasts.map(toast => (
            <div key={toast.id} className="pointer-events-auto">
               {toast.error
                  ? <ErrorToast toast={{ ...toast, error: toast.error }} onDismiss={dismissToast} onHold={holdToast} onPin={pinToast} />
                  : <Toast toast={toast} onDismiss={dismissToast} />}
            </div>
         ))}
      </div>
   )
}
