// Small color helpers for custom deck designs. Colors are 6-digit hex
// without "#", the way PowerPoint and the themes store them.

export const isHex = (c: unknown): c is string => typeof c === "string" && /^[0-9a-f]{6}$/i.test(c);

const toRgb = (hex: string) => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
const toHex = (rgb: number[]) =>
  rgb.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0")).join("").toUpperCase();

export function hexToHsl(hex: string): [number, number, number] {
  const [r, g, b] = toRgb(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

export function hslToHex(h: number, s: number, l: number): string {
  h = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return toHex([r + m, g + m, b + m]);
}

/** Turn a color's hue by `deg`, keeping how light and how strong it is. Grays stay gray. */
export function rotateHue(hex: string, deg: number): string {
  const [h, s, l] = hexToHsl(hex);
  return s < 0.12 ? hex.toUpperCase() : hslToHex(h + deg, s, l);
}

function luminance(hex: string) {
  const [r, g, b] = toRgb(hex).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two colors, 1 to 21. */
export function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** Make `fg` lighter or darker (whichever works) until it reaches `min` contrast on every background. */
export function fixContrast(fg: string, bgs: string[], min: number): string {
  if (bgs.every((b) => contrast(fg, b) >= min)) return fg;
  const [h, s, l] = hexToHsl(fg);
  // The smallest lightness change that works, so the color stays recognizable.
  let best: string | null = null;
  let bestStep = Infinity;
  for (const dir of [-1, 1]) {
    for (let step = 1; step <= 50 && step < bestStep; step++) {
      const c = hslToHex(h, s, Math.min(1, Math.max(0, l + dir * step * 0.02)));
      if (bgs.every((b) => contrast(c, b) >= min)) {
        best = c;
        bestStep = step;
        break;
      }
    }
  }
  if (best) return best;
  // Nothing in between works (e.g. a mid-tone background): use black or white.
  return Math.min(...bgs.map((b) => contrast("000000", b))) >= Math.min(...bgs.map((b) => contrast("FFFFFF", b))) ? "000000" : "FFFFFF";
}
