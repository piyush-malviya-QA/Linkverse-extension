const ENTITY_MAP: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#039;': "'",
  '&#x27;': "'",
  '&apos;': "'",
};

const ENTITY_RE     = /&(?:amp|lt|gt|quot|#039|#x27|apos);/g;
const HEX_ENTITY_RE = /&#x([0-9a-fA-F]+);/gi;  // &#x967; &#xa0; &#x1f43e; etc.
const DEC_ENTITY_RE = /&#(\d+);/g;              // &#8203; &#127998; etc.

export function decodeHtmlEntities(text: string): string {
  if (!text || text.indexOf('&') === -1) return text;
  let result = text.replace(ENTITY_RE, match => ENTITY_MAP[match] ?? match);
  // Hex numeric entities (e.g. Hindi, emoji, non-Latin scripts)
  result = result.replace(HEX_ENTITY_RE, (_, hex) => {
    try { return String.fromCodePoint(parseInt(hex, 16)); } catch { return ''; }
  });
  // Decimal numeric entities — use fromCodePoint (not fromCharCode) to handle emoji (>U+FFFF)
  result = result.replace(DEC_ENTITY_RE, (_, dec) => {
    try { return String.fromCodePoint(parseInt(dec, 10)); } catch { return ''; }
  });
  return result;
}
