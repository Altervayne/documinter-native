/** The fold id of a guide category in the Block panel, stable across renames; Uncategorized (null) has no id of its own. */
export function guideCategoryFoldId(categoryId: string | null): string {
   return `guides:category:${categoryId ?? ''}`
}
