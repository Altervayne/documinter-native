/** The app's version, injected at build time (vite.config.ts `define`). The test runner has no such constant, so it
 *  reads as 'unknown' there. */
export const APP_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'unknown'
