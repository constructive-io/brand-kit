# Constructive logo

The official Constructive mark as a Constructive3D digital asset: six identical cubes on the brand kit's
Yz isometric lattice, forming the squared-off C (spine on the left, open side on the right).

The grid, from `constructive-io/brand-kit` `DESIGN.md` (rows top to bottom):

```
0 1 1
1 0 0
1 0 0
0 1 1
```

The brand kit places grid cell (row, col) at (0, -col, -row) in its Z-up space and views it from the
(1, 1, 1) diagonal. Constructive3D is Y-up, so the same lattice is (row, col) -> (col, -row, 0), seen from
the (1, 1, -1) diagonal. The mark stands on the ground, centred on x = 0, with a 1 m cube by default.

## Files

| File | Colourway | Top / left / right faces |
| --- | --- | --- |
| `constructive-logo.c3d` | solid (default) | #4FBDFF / #0186D6 / #01A1FF |
| `constructive-logo-light.c3d` | light | #FFFFFF / #FFFFFF / #01A1FF |
| `constructive-logo-dark.c3d` | dark | #232323 / #232323 / #01A1FF |
| `constructive-logo-brand.c3d` | brand | #01A1FF / #01A1FF / #FFFFFF |
| `constructive-logo-mono.c3d` | mono | #FFFFFF / #FFFFFF / #FFFFFF |

Face colours are vertex colours, converted from the brand kit's sRGB hex values to linear RGB, so a flat
ambient light of pi shows each brand colour exactly.

All five files are written by `tools/generate.mjs` from the grid and the colourways. Edit the generator,
then run `node tools/generate.mjs` in this folder.

## Use it

```
import "constructive-logo.c3d" as logo
```

## Controls

Each control is a null inside the asset, so it draws nothing. Its value is one of its parameters.

- **Cube size**: `/obj/logo/cube_size`, scale x (default 1, the cube edge in metres).
  `select /obj/logo/cube_size` then `scale 2 2 2`.
  Every cube's place (`cube_rRcC` tx/ty) and its scale (`cube_rRcC_mesh` sx/sy/sz) are channel
  expressions on `cube_size/sx`, so the cubes grow or shrink together and always stay flush.
- **Assemble**: `/obj/logo/assemble` ty, 0 = cubes out away from the mark, 1 = locked in the C (default).
  Cubes fly in from outside along the line from the mark's centre, top row first.
- **Explode**: `/obj/logo/explode` ty, 0 = at rest (default), 1 = flown apart radially.

The animation offsets are multiplied by the cube size too, so the motion scales with the mark.

## Scenes

- `scenes/hero.c3d`: canonical isometric hero view, solid colourway.
- `scenes/sizes.c3d`: the same asset at 0.5 m, 1 m and 2 m cubes, each still flush.
- `scenes/colorways.c3d`: the five colourways in a row.
- `scenes/assemble.c3d`: 4 s at 30 fps, the cubes assemble into the C.
- `scenes/explode.c3d`: 5 s at 30 fps, the mark flies apart and comes back together.

Render one with the Constructive3D Blender renderer (from a checkout of the Constructive3D repository), for example:

```
node <constructive-3d>/packages/blender/dist/cli.js scenes/hero.c3d -o hero.png --samples 96 --gpu --width 1200 --height 1200
node <constructive-3d>/packages/blender/dist/cli.js scenes/assemble.c3d -o assemble.png --frame 55 --samples 48 --gpu
```

These files come from the Constructive3D repository (`examples/constructive-logo`, commit `3d7bb020`). They are
plain text and add no dependencies to this repository.
