/** A picked color as the shape stores it: `#rrggbb` while fully opaque, `#rrggbbaa` once it carries an alpha. */
export function storedColor(hex: string): string {
   return /^#[0-9a-f]{6}ff$/i.test(hex) ? hex.slice(0, 7) : hex
}
