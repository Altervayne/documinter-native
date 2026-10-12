/*
 * The build and system an entry records. Everything here is synchronous and free of IPC, so it still works
 * when the native bridge is the thing that broke: the version comes from the bundle, the platform from the
 * webview's user agent, the language from the stored app preference. The user agent cannot name the system
 * edition or build ("Windows NT 10.0" covers Windows 10 and 11), so the native side's name for it is asked
 * once at startup and replaces that part once known.
 */

// -- Utils Imports --
import { isTauri } from '../platform'

// -- Type Imports --
import type { ErrorEnvironment } from './errorEntry'

const LANGUAGE_STORAGE_KEY = 'documinter-lang'
const MAX_PLATFORM_LENGTH = 300

// ####################
// # PLATFORM         #
// ####################

/** A short platform line from a user agent: the system, the architecture, and the web engine with its
 *  version (WebView2 on Windows). `systemName` (the native side's "Windows 11 Pro 10.0.26200") stands in
 *  for the system the agent reports. Falls back to the raw agent, capped, when nothing is recognized. */
export function describePlatform(userAgent: string, systemName: string | null = null): string {
   const parts: string[] = []

   const windows = /Windows NT ([\d.]+)/.exec(userAgent)
   const mac = /Mac OS X ([\d_.]+)/.exec(userAgent)
   if (systemName !== null) parts.push(systemName)
   else if (windows) parts.push(`Windows NT ${windows[1]}`)
   else if (mac) parts.push(`macOS ${mac[1].replace(/_/g, '.')}`)
   else if (/Linux/.test(userAgent)) parts.push('Linux')

   const architecture = /\b(x64|x86_64|aarch64|arm64|Win64|WOW64)\b/.exec(userAgent)
   if (architecture) parts.push(architecture[1] === 'Win64' ? 'x64' : architecture[1])

   const edge = /Edg\/([\d.]+)/.exec(userAgent)
   const webKit = /AppleWebKit\/([\d.]+)/.exec(userAgent)
   const chrome = /Chrome\/([\d.]+)/.exec(userAgent)
   if (edge) parts.push(`WebView2 ${edge[1]}`)
   else if (chrome) parts.push(`Chromium ${chrome[1]}`)
   else if (webKit) parts.push(`WebKit ${webKit[1]}`)

   if (parts.length === 0) {
      return userAgent.length > MAX_PLATFORM_LENGTH ? `${userAgent.slice(0, MAX_PLATFORM_LENGTH - 3)}...` : userAgent
   }
   return parts.join(', ')
}

// ####################
// # ENVIRONMENT      #
// ####################

let nativeSystemName: string | null = null

/** The system name the native side reports, used by every entry from now on. */
export function setSystemName(name: string): void {
   const trimmed = name.trim()
   nativeSystemName = trimmed === '' ? null : trimmed.slice(0, MAX_PLATFORM_LENGTH)
}

function readLanguage(): string {
   try {
      return globalThis.localStorage?.getItem(LANGUAGE_STORAGE_KEY) ?? 'en'
   } catch {
      return 'en'
   }
}

/** The environment of this run, read fresh so a language change shows on the next entry. */
export function currentErrorEnvironment(): ErrorEnvironment {
   const userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent
   const appBuild = typeof __APP_BUILD__ === 'string' && __APP_BUILD__ !== '' ? __APP_BUILD__ : undefined
   return {
      appVersion: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'unknown',
      appBuild,
      appTarget:  isTauri() ? 'desktop' : 'web',
      platform:   describePlatform(userAgent, nativeSystemName),
      language:   readLanguage(),
   }
}
