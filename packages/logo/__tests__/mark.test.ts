import { bounds, depth, exposedFaces, sortByDepth } from '@constructive-io/brand-geometry';

import {
  exportMark,
  MARK,
  MARK_GRID,
  renderAppIcon,
  renderFavicon,
  renderLockup,
  renderMark,
  renderMaskMark,
} from '../src';

describe('mark', () => {
  it('is six cubes', () => {
    expect(MARK.voxels).toHaveLength(6);
    expect(MARK_GRID.flat().filter((c) => c === 1)).toHaveLength(6);
  });

  it('lies on the X = 0 wall', () => {
    expect(MARK.voxels.every((v) => v.x === 0)).toBe(true);
    expect(bounds(MARK)).toEqual({ min: { x: 0, y: -2, z: -3 }, max: { x: 1, y: 1, z: 1 } });
  });

  it('sorts back to front', () => {
    const d = sortByDepth(MARK).map(depth);
    expect(d).toEqual([...d].sort((a, b) => a - b));
  });

  it('has the expected exposed face count', () => {
    // 6 cubes × 6 faces = 36, minus 2 per shared face.
    // Shared faces: (0,1)-(0,2), (1,0)-(2,0), (3,1)-(3,2) → 3 pairs.
    expect(exposedFaces(MARK)).toHaveLength(36 - 6);
  });

  it('renders SVG and OBJ from the same model', () => {
    expect(renderMark().svg).toContain('<svg');
    expect(exportMark().obj).toContain('constructive-mark');
  });
});

describe('lockups and icons', () => {
  it('renders official-proportion lockups with derived mark geometry', () => {
    const horiz = renderLockup({ variant: 'horizontal', theme: 'light' });
    expect(horiz.viewBox).toBe('0 0 2441 648');
    expect(horiz.svg).toContain('fill="#01A1FF"');
    expect(horiz.svg).toContain('fill="#232323"');

    const scaled = renderLockup({ variant: 'vertical', theme: 'dark', width: 240 });
    expect(scaled.width).toBe(240);
    expect(scaled.height).toBe(249);
    expect(scaled.svg).toContain('fill="#F3F6FA"');
  });

  it('renders favicons, app icons, and CSS-mask-safe silhouettes', () => {
    const fav = renderFavicon({ size: 48 });
    expect(fav.viewBox).toBe('0 0 48 48');

    const tile = renderAppIcon({ size: 1024, style: 'tile' });
    expect(tile.viewBox).toBe('0 0 1024 1024');
    expect(tile.svg).toContain('rx="185"');

    const mask = renderMaskMark();
    expect(mask.viewBox).toBe('0 0 612 965');
    expect(mask.svg).not.toContain('fill="#FFFFFF"');
    expect(mask.svg).toContain('fill="#01A1FF"');
  });
});
