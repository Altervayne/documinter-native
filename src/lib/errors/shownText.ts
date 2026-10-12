/*
 * The words a failure toast shows, filled from an i18n line such as `Couldn't save "{title}".`
 */

/** Fills each `{key}` of `template` with its value. Replaced through a function, so a `$` in a title is kept as
 *  typed. */
export function fillShown(template: string, values: Readonly<Record<string, string | number>>): string {
   return template.replace(/\{(\w+)\}/g, (placeholder, key: string) =>
      Object.hasOwn(values, key) ? String(values[key]) : placeholder)
}

/** Fills the one form for a count of one, the other form otherwise; `{count}` is filled with the count. */
export function fillCounted(
   count:  number,
   one:    string,
   many:   string,
   values: Readonly<Record<string, string | number>> = {},
): string {
   return fillShown(count === 1 ? one : many, { ...values, count })
}
