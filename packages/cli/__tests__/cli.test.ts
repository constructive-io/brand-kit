import { generateAll, iconCommand, lockupCommand, objCommand, parseArgs, planeSlug, svgCommand } from '../src';

describe('parseArgs', () => {
  it('parses command, positionals and flags', () => {
    expect(parseArgs(['svg', 'text', 'HI', '--mode', 'outline', '--size=40', '--annotate'])).toEqual({
      command: 'svg',
      positional: ['text', 'HI'],
      flags: { mode: 'outline', size: '40', annotate: true },
    });
  });
});

describe('svgCommand', () => {
  it('renders the mark by default', () => {
    expect(svgCommand([], {})).toContain('<svg');
  });
  it('renders grids and text', () => {
    expect(svgCommand(['grid', '011/100/100/011'], {})).toBe(svgCommand(['mark'], {}));
    expect(svgCommand(['text', 'C'], { mode: 'wireframe' })).toContain('opacity=');
  });
  it('rejects bad input', () => {
    expect(() => svgCommand(['nope'], {})).toThrow(/unknown model/);
    expect(() => svgCommand([], { plane: 'qq' })).toThrow(/unknown plane/);
    expect(() => svgCommand([], { colorway: 'neon' })).toThrow(/unknown colorway/);
  });
});

describe('objCommand', () => {
  it('names outputs', () => {
    const r = objCommand(['text', 'Hi there'], {});
    expect(r.name).toBe('text-hi-there');
    expect(r.obj).toContain('o text-hi-there');
    expect(r.mtl).toContain('newmtl');
  });
});

describe('generateAll', () => {
  it('produces a stable file set', () => {
    const files = generateAll();
    const paths = files.map((f) => f.path);
    expect(paths).toContain('svg/mark-light.svg');
    expect(paths).toContain('svg/mark-brand.svg');
    expect(paths).toContain('svg/mark-wireframe.svg');
    expect(paths).toContain('svg/mark-mask.svg');
    expect(paths).toContain('svg/lockups/constructive-horiz-light.svg');
    expect(paths).toContain('svg/lockups/constructive-vertical-dark.svg');
    expect(paths).toContain('svg/icons/favicon-48.svg');
    expect(paths).toContain('svg/icons/app-icon-1024.svg');
    expect(paths).toContain('svg/icons/app-icon-tile-1024.svg');
    expect(paths).toContain('svg/icons/mark-mask-612x965.svg');
    expect(paths).toContain('svg/planes/mark-neg-y_z.svg');
    expect(paths).toContain('svg/alphabet/C.svg');
    expect(paths).toContain('obj/constructive-mark.obj');
    expect(new Set(paths).size).toBe(paths.length);
    expect(files.every((f) => f.content.length > 0)).toBe(true);
  });
});

describe('lockupCommand and iconCommand', () => {
  it('renders lockups and icons with custom sizes', () => {
    expect(lockupCommand(['horizontal'], { theme: 'brand', width: '320' })).toContain('width="320"');
    expect(iconCommand(['favicon'], { size: '32' })).toContain('viewBox="0 0 32 32"');
    expect(iconCommand(['app-icon-tile'], {})).toContain('rx="185"');
    expect(iconCommand(['mask'], {})).toContain('viewBox="0 0 612 965"');
  });
});

describe('planeSlug', () => {
  it('encodes negative axes so names differ on case-insensitive filesystems', () => {
    expect(planeSlug('xy')).toBe('x_y');
    expect(planeSlug('Yz')).toBe('neg-y_z');
  });
});

describe('generateAll', () => {
  it('produces no paths that collide when case is folded', () => {
    const lower = generateAll().map((f) => f.path.toLowerCase());
    expect(new Set(lower).size).toBe(lower.length);
  });
});
