/*
 * The echo spike's switch, a developer tool kept in localStorage and turned from the perf trace panel. `all` draws
 * an echo for every typed insert, so every kind of line can be measured; `gated` draws it only where the gate says
 * the swap stays invisible. The native side walks the runs the echo reads only while the switch is on, so with it
 * off nothing is asked for and nothing extra is sent.
 */

// -- Library Imports --
import { invoke } from '@tauri-apps/api/core'

// #########
// # TYPES #
// #########

export type EchoSpikeMode = 'off' | 'all' | 'gated'

// #############
// # CONSTANTS #
// #############

const STORAGE_KEY = 'documinter-echo-spike'

const MODES: readonly EchoSpikeMode[] = ['off', 'all', 'gated']

// ##############
// # PUBLIC API #
// ##############

export function echoSpikeMode(): EchoSpikeMode {
   try {
      const stored = window.localStorage.getItem(STORAGE_KEY)
      return MODES.find(mode => mode === stored) ?? 'off'
   } catch {
      return 'off'
   }
}

export function nextEchoSpikeMode(mode: EchoSpikeMode): EchoSpikeMode {
   return MODES[(MODES.indexOf(mode) + 1) % MODES.length]
}

/** Tells the native side whether to walk the runs. Best-effort: outside the desktop app there is no native side. */
export async function syncNativeEchoSpike(mode: EchoSpikeMode): Promise<void> {
   try {
      await invoke('typst_echo_spike_set', { enabled: mode !== 'off' })
   } catch {
      // No native side.
   }
}

/** Stores a mode and tells the native side; the caller reloads, so every page is walked again under it. */
export async function setEchoSpikeMode(mode: EchoSpikeMode): Promise<void> {
   try {
      if (mode === 'off') window.localStorage.removeItem(STORAGE_KEY)
      else window.localStorage.setItem(STORAGE_KEY, mode)
   } catch {
      // Storage refused: the mode stays as it was.
   }
   await syncNativeEchoSpike(mode)
}
