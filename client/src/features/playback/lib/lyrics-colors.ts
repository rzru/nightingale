import type { AppConfig } from '@/types/AppConfig';

export type RgbaColor = {
  r: number;
  g: number;
  b: number;
  a: number;
};

export type LyricsColors = {
  backdrop: RgbaColor;
  unsung: RgbaColor;
  sung: RgbaColor;
};

export const LYRICS_BACKDROP_DEFAULT: RgbaColor = { r: 0, g: 0, b: 0, a: 0.4 };
export const LYRICS_UNSUNG_DEFAULT: RgbaColor = { r: 255, g: 255, b: 255, a: 0.5 };
export const LYRICS_SUNG_DEFAULT: RgbaColor = { r: 255, g: 255, b: 255, a: 1 };

const NEXT_BACKDROP_ALPHA_SCALE = 0.625;
const NEXT_LINE_ALPHA_SCALE = 0.7;

export const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const roundAlpha = (alpha: number) => Math.round(clamp(alpha, 0, 1) * 100) / 100;

export const normalizeRgba = (color: RgbaColor): RgbaColor => ({
  r: Math.round(clamp(color.r, 0, 255)),
  g: Math.round(clamp(color.g, 0, 255)),
  b: Math.round(clamp(color.b, 0, 255)),
  a: roundAlpha(color.a),
});

export const rgbaCss = (color: RgbaColor): string =>
  `rgba(${color.r}, ${color.g}, ${color.b}, ${color.a})`;

export const rgbaString = (color: RgbaColor): string => rgbaCss(normalizeRgba(color));

export const sameRgba = (a: RgbaColor, b: RgbaColor): boolean =>
  a.r === b.r && a.g === b.g && a.b === b.b && a.a === b.a;

export const scaleAlpha = (color: RgbaColor, factor: number): RgbaColor => ({
  ...color,
  a: roundAlpha(color.a * factor),
});

export type Hsv = { h: number; s: number; v: number };

export function rgbToHsv(color: RgbaColor): Hsv {
  const r = color.r / 255;
  const g = color.g / 255;
  const b = color.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let h = 0;

  if (delta > 0) {
    if (max === r) {
      h = 60 * (((g - b) / delta) % 6);
    } else if (max === g) {
      h = 60 * ((b - r) / delta + 2);
    } else {
      h = 60 * ((r - g) / delta + 4);
    }
  }

  return {
    h: (h + 360) % 360,
    s: max === 0 ? 0 : delta / max,
    v: max,
  };
}

export function hsvToRgb({ h, s, v }: Hsv): Pick<RgbaColor, 'r' | 'g' | 'b'> {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r1 = c;
  let g1 = x;
  let b1 = 0;

  if (h >= 60 && h < 120) {
    r1 = x;
    g1 = c;
    b1 = 0;
  } else if (h >= 120 && h < 180) {
    r1 = 0;
    g1 = c;
    b1 = x;
  } else if (h >= 180 && h < 240) {
    r1 = 0;
    g1 = x;
    b1 = c;
  } else if (h >= 240 && h < 300) {
    r1 = x;
    g1 = 0;
    b1 = c;
  } else if (h >= 300) {
    r1 = c;
    g1 = 0;
    b1 = x;
  }

  return {
    r: (r1 + m) * 255,
    g: (g1 + m) * 255,
    b: (b1 + m) * 255,
  };
}

export type Oklch = {
  l: number;
  c: number;
  h: number;
};

const normalizeHue = (hue: number) => ((hue % 360) + 360) % 360;

const srgbToLinear = (channel: number) => {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};

const linearToSrgb = (value: number) => {
  const channel = clamp(value, 0, 1);
  return channel <= 0.0031308 ? channel * 12.92 : 1.055 * channel ** (1 / 2.4) - 0.055;
};

export function rgbaToOklch(color: RgbaColor): Oklch {
  const r = srgbToLinear(color.r);
  const g = srgbToLinear(color.g);
  const b = srgbToLinear(color.b);

  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;

  const lRoot = Math.cbrt(l);
  const mRoot = Math.cbrt(m);
  const sRoot = Math.cbrt(s);

  const lightness = 0.2104542553 * lRoot + 0.793617785 * mRoot - 0.0040720468 * sRoot;
  const a = 1.9779984951 * lRoot - 2.428592205 * mRoot + 0.4505937099 * sRoot;
  const bAxis = 0.0259040371 * lRoot + 0.7827717662 * mRoot - 0.808675766 * sRoot;
  const chroma = Math.hypot(a, bAxis);

  return {
    l: lightness,
    c: chroma,
    h: chroma < 1e-5 ? 0 : normalizeHue((Math.atan2(bAxis, a) * 180) / Math.PI),
  };
}

export function oklchToRgb({ l, c, h }: Oklch): Pick<RgbaColor, 'r' | 'g' | 'b'> {
  const hueRadians = (h * Math.PI) / 180;
  const a = c * Math.cos(hueRadians);
  const bAxis = c * Math.sin(hueRadians);

  const lRoot = l + 0.3963377774 * a + 0.2158037573 * bAxis;
  const mRoot = l - 0.1055613458 * a - 0.0638541728 * bAxis;
  const sRoot = l - 0.0894841775 * a - 1.291485548 * bAxis;

  const lCube = lRoot ** 3;
  const mCube = mRoot ** 3;
  const sCube = sRoot ** 3;

  const rLinear = 4.0767416621 * lCube - 3.3077115913 * mCube + 0.2309699292 * sCube;
  const gLinear = -1.2684380046 * lCube + 2.6097574011 * mCube - 0.3413193965 * sCube;
  const bLinear = -0.0041960863 * lCube - 0.7034186147 * mCube + 1.707614701 * sCube;

  return {
    r: Math.round(linearToSrgb(rLinear) * 255),
    g: Math.round(linearToSrgb(gLinear) * 255),
    b: Math.round(linearToSrgb(bLinear) * 255),
  };
}

export function interpolateOklch(from: Oklch, to: Oklch, t: number): Oklch {
  const p = clamp(t, 0, 1);
  const fromNeutral = from.c < 1e-5;
  const toNeutral = to.c < 1e-5;
  let hue = from.h;

  if (!fromNeutral && !toNeutral) {
    const delta = ((to.h - from.h + 540) % 360) - 180;
    hue = normalizeHue(from.h + delta * p);
  } else if (fromNeutral && !toNeutral) {
    hue = to.h;
  } else if (!fromNeutral && toNeutral) {
    hue = from.h;
  }

  return {
    l: from.l + (to.l - from.l) * p,
    c: from.c + (to.c - from.c) * p,
    h: hue,
  };
}

export const lyricsNextBackdropColor = (backdrop: RgbaColor): RgbaColor =>
  scaleAlpha(backdrop, NEXT_BACKDROP_ALPHA_SCALE);

export const lyricsNextLineColor = (unsung: RgbaColor): RgbaColor =>
  scaleAlpha(unsung, NEXT_LINE_ALPHA_SCALE);

export const DEFAULT_LYRICS_COLORS: LyricsColors = {
  backdrop: LYRICS_BACKDROP_DEFAULT,
  unsung: LYRICS_UNSUNG_DEFAULT,
  sung: LYRICS_SUNG_DEFAULT,
};

export function parseRgba(value: string | null | undefined, fallback: RgbaColor): RgbaColor {
  if (typeof value !== 'string') {
    return fallback;
  }

  const match = value
    .trim()
    .match(
      /^rgba?\(\s*([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)(?:\s*,\s*([+-]?(?:\d+\.?\d*|\.\d+)))?\s*\)$/i,
    );
  if (match === null) {
    return fallback;
  }

  const rText = match.at(1);
  const gText = match.at(2);
  const bText = match.at(3);
  const aText = match.at(4);
  if (rText === undefined || gText === undefined || bText === undefined) {
    return fallback;
  }

  const r = Number(rText);
  const g = Number(gText);
  const b = Number(bText);
  const a = aText === undefined ? 1 : Number(aText);
  if (![r, g, b, a].every(Number.isFinite)) {
    return fallback;
  }

  return normalizeRgba({ r, g, b, a });
}

export const lyricsColorsFromConfig = (
  config:
    | Pick<AppConfig, 'lyrics_backdrop_color' | 'lyrics_unsung_color' | 'lyrics_sung_color'>
    | null
    | undefined,
): LyricsColors => ({
  backdrop: parseRgba(config?.lyrics_backdrop_color, LYRICS_BACKDROP_DEFAULT),
  unsung: parseRgba(config?.lyrics_unsung_color, LYRICS_UNSUNG_DEFAULT),
  sung: parseRgba(config?.lyrics_sung_color, LYRICS_SUNG_DEFAULT),
});
