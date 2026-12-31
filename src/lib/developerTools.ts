/*
 * Whether this build carries the developer tools: the Typst perf trace with its panel and shortcut, the lift trace,
 * the typing bench and the echo's debug switch. A release carries none, and ignores what an earlier build stored for
 * them. `vite build --mode trace` makes an optimized build that keeps them, to measure one.
 */

/** Read at build time, so a release drops the code behind it. */
export const HAS_DEVELOPER_TOOLS = import.meta.env.MODE !== 'production'
