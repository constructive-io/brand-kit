import { colors, colorways } from '@constructive-io/brand-geometry';
import { renderSvgFitted, TargetBox } from '@constructive-io/brand-svg';

import { MARK } from './mark';
import { WORDMARK_HORIZ_PATHS, WORDMARK_VERTICAL_PATHS } from './wordmark';

export type LockupVariant = 'mark' | 'horizontal' | 'vertical';
export type LockupTheme = 'light' | 'dark' | 'brand';

export interface LockupSpec {
  width: number;
  height: number;
  markBox: TargetBox;
  wordmark?: readonly string[];
}

export const LOCKUP_SPECS: Record<LockupVariant, LockupSpec> = {
  mark: {
    width: 612,
    height: 965,
    markBox: { x: 0, y: 0, width: 612, height: 965 },
  },
  horizontal: {
    width: 2441,
    height: 648,
    markBox: { x: 0, y: 0, width: 410.3, height: 648 },
    wordmark: WORDMARK_HORIZ_PATHS,
  },
  vertical: {
    width: 1195,
    height: 1239,
    markBox: { x: 291, y: 0, width: 611.4, height: 965 },
    wordmark: WORDMARK_VERTICAL_PATHS,
  },
};

const TEXT_FILL: Record<LockupTheme, string> = {
  light: colors.ink,
  dark: colors.mist,
  brand: colors.white,
};

export interface LockupOptions {
  variant?: LockupVariant;
  theme?: LockupTheme;
  /** Output width attribute in px; defaults to the canonical spec width. */
  width?: number;
  /** Output height attribute in px; defaults to the canonical spec height. */
  height?: number;
  /** Stroke width as a fraction of cube edge length. Defaults to 1/12. */
  strokeRatio?: number;
}

export interface LockupResult {
  svg: string;
  width: number;
  height: number;
  viewBox: string;
}

/** Render an official-proportion Constructive mark or lockup derived from `MARK`. */
export function renderLockup(opts: LockupOptions = {}): LockupResult {
  const variant = opts.variant ?? 'mark';
  const theme = opts.theme ?? 'light';
  const spec = LOCKUP_SPECS[variant];
  const cw = colorways[theme];

  let outW = opts.width ?? spec.width;
  let outH = opts.height ?? spec.height;
  if (opts.width !== undefined && opts.height === undefined) {
    outH = Math.round((opts.width * spec.height) / spec.width);
  } else if (opts.height !== undefined && opts.width === undefined) {
    outW = Math.round((opts.height * spec.width) / spec.height);
  }

  const fitted = renderSvgFitted(MARK, spec.markBox, {
    mode: 'filled',
    colors: cw,
    stroke: cw.stroke,
    strokeRatio: opts.strokeRatio ?? 1 / 12,
  });

  const viewBox = `0 0 ${spec.width} ${spec.height}`;
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${outW}" height="${outH}" viewBox="${viewBox}" fill="none">`,
    fitted.inner,
  ];

  if (spec.wordmark) {
    const fill = TEXT_FILL[theme];
    const wordmarkPaths = spec.wordmark.map((d) => `    <path d="${d}"/>`).join('\n');
    parts.push(`  <g fill="${fill}" stroke="none">\n${wordmarkPaths}\n  </g>`);
  }

  parts.push('</svg>\n');
  return { svg: parts.join('\n'), width: outW, height: outH, viewBox };
}

export interface FaviconOptions {
  /** Square canvas size in px. Defaults to 48. */
  size?: number;
  theme?: LockupTheme;
  background?: string;
}

/** Render a square favicon derived from `MARK` with small-size stroke weight. */
export function renderFavicon(opts: FaviconOptions = {}): LockupResult {
  const size = opts.size ?? 48;
  const theme = opts.theme ?? 'light';
  const cw = colorways[theme];
  const fitted = renderSvgFitted(
    MARK,
    { x: 0, y: 0, width: size, height: size },
    {
      mode: 'filled',
      colors: cw,
      stroke: cw.stroke,
      margin: size * 0.04,
      strokeRatio: 0.115,
    },
  );
  const viewBox = `0 0 ${size} ${size}`;
  const bg = opts.background ? `  <rect width="${size}" height="${size}" fill="${opts.background}"/>\n` : '';
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${viewBox}" fill="none">\n` +
    `${bg}${fitted.inner}\n</svg>\n`;
  return { svg, width: size, height: size, viewBox };
}

export type AppIconStyle = 'full' | 'tile';

export interface AppIconOptions {
  /** Square canvas size in px. Defaults to 1024. */
  size?: number;
  /** `full` fills the square canvas; `tile` renders a macOS-proportioned rounded tile. */
  style?: AppIconStyle;
  theme?: LockupTheme;
  background?: string;
}

/** Render a square app icon (full-bleed or macOS rounded tile) derived from `MARK`. */
export function renderAppIcon(opts: AppIconOptions = {}): LockupResult {
  const size = opts.size ?? 1024;
  const style = opts.style ?? 'full';
  const theme = opts.theme ?? 'brand';
  const defaultBg = theme === 'dark' ? colors.ink : theme === 'light' ? colors.white : colors.blue;
  const bg = opts.background ?? defaultBg;
  const cw = colorways[theme];

  const isTile = style === 'tile';
  const margin = isTile ? size * 0.22 : size * 0.125;
  const fitted = renderSvgFitted(
    MARK,
    { x: 0, y: 0, width: size, height: size },
    {
      mode: 'filled',
      colors: cw,
      stroke: cw.stroke,
      margin,
      strokeRatio: 1 / 11,
    },
  );

  const scale = size / 1024;
  const tileInset = Number((100 * scale).toFixed(2));
  const tileSize = Number((824 * scale).toFixed(2));
  const tileRx = Number((185 * scale).toFixed(2));
  const bgEl = isTile
    ? `  <rect x="${tileInset}" y="${tileInset}" width="${tileSize}" height="${tileSize}" rx="${tileRx}" fill="${bg}"/>`
    : `  <rect width="${size}" height="${size}" fill="${bg}"/>`;

  const viewBox = `0 0 ${size} ${size}`;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${viewBox}" fill="none">\n` +
    `${bgEl}\n${fitted.inner}\n</svg>\n`;
  return { svg, width: size, height: size, viewBox };
}

export interface MaskMarkOptions {
  width?: number;
  height?: number;
  strokeRatio?: number;
}

/** Render a CSS-mask-safe Constructive mark silhouette derived from `MARK`. */
export function renderMaskMark(opts: MaskMarkOptions = {}): LockupResult {
  const width = opts.width ?? 612;
  const height = opts.height ?? 965;
  const fitted = renderSvgFitted(
    MARK,
    { x: 0, y: 0, width, height },
    {
      mode: 'mask',
      colors: colorways.light,
      stroke: colorways.light.stroke,
      strokeRatio: opts.strokeRatio ?? 1 / 12,
    },
  );
  const viewBox = `0 0 ${width} ${height}`;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${viewBox}" fill="none">\n` +
    `${fitted.inner}\n</svg>\n`;
  return { svg, width, height, viewBox };
}
