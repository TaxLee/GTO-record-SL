export const ranks = Array.from('AKQJT98765432')
export const signs = { s: '♠', h: '♥', c: '♣', d: '♦' }
export const deck = Object.keys(signs).flatMap((s) => ranks.map((r) => r + s))
export function parseCards(text: string): string[] | null {
  const norm = text
    .replace(/[\s,，\uFE0E\uFE0F]/gu, '')
    .replace(/♠/g, 's')
    .replace(/♥/g, 'h')
    .replace(/♣/g, 'c')
    .replace(/♦/g, 'd')
    .replace(/10/g, 'T')
  if (!/^(?:[AKQJT2-9][shcd])*$/i.test(norm)) return null
  return (norm.match(/../g) ?? []).map((c) => c[0].toUpperCase() + c[1].toLowerCase())
}
