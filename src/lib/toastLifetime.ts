/*
 * How long a toast stays: a countdown that pauses while the pointer is on the toast and stops for good once
 * the toast is pinned (an error toast whose Details were opened stays until it is closed). Pure, with the
 * clock passed in, so the provider only schedules a timer for `closesAt`.
 */

// ####################
// # TYPES            #
// ####################

export interface ToastLifetime {
   /** Time left, counted from `runningSince` while running. */
   remainingMs:  number
   /** When the countdown last resumed, or null while it is held. */
   runningSince: number | null
   hovered:      boolean
   pinned:       boolean
}

// ####################
// # TRANSITIONS      #
// ####################

function isHeld(lifetime: Pick<ToastLifetime, 'hovered' | 'pinned'>): boolean {
   return lifetime.hovered || lifetime.pinned
}

/** The lifetime under a new hover / pin state: a countdown that becomes held banks the time it ran, one
 *  that is released resumes from now. */
function withHold(lifetime: ToastLifetime, hovered: boolean, pinned: boolean, now: number): ToastLifetime {
   const wasHeld = isHeld(lifetime)
   const nowHeld = isHeld({ hovered, pinned })
   if (!wasHeld && nowHeld && lifetime.runningSince !== null) {
      const remainingMs = Math.max(0, lifetime.remainingMs - (now - lifetime.runningSince))
      return { remainingMs, runningSince: null, hovered, pinned }
   }
   if (wasHeld && !nowHeld) return { ...lifetime, runningSince: now, hovered, pinned }
   return { ...lifetime, hovered, pinned }
}

export function startLifetime(durationMs: number, now: number): ToastLifetime {
   return { remainingMs: durationMs, runningSince: now, hovered: false, pinned: false }
}

export function hoverLifetime(lifetime: ToastLifetime, hovered: boolean, now: number): ToastLifetime {
   return withHold(lifetime, hovered, lifetime.pinned, now)
}

/** Pins the toast: it no longer closes on its own. */
export function pinLifetime(lifetime: ToastLifetime, now: number): ToastLifetime {
   return withHold(lifetime, lifetime.hovered, true, now)
}

/** A fresh countdown of `durationMs` (the same failure again), keeping the hover and pin state. */
export function restartLifetime(lifetime: ToastLifetime, durationMs: number, now: number): ToastLifetime {
   return { ...lifetime, remainingMs: durationMs, runningSince: isHeld(lifetime) ? null : now }
}

/** When the toast closes on its own, or null while it is held. */
export function closesAt(lifetime: ToastLifetime): number | null {
   return lifetime.runningSince === null ? null : lifetime.runningSince + lifetime.remainingMs
}
