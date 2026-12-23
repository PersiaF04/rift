import { readFileSync } from 'node:fs';
import type { Surface } from '../../apps/mobile/src/api/types.ts';
import type { Frame } from '../../apps/mobile/src/lens/redact.ts';
import { SURFACES } from '../../apps/mobile/src/lens/scene.ts';

export type Lighting = 'daylight' | 'warm-lamp' | 'cool-led' | 'dim';
export type Variant = 'tidy' | 'cluttered' | 'angled' | 'close-up' | 'wide' | 'shadowed';
export type SceneFixture = {
  id: string;
  surface: Surface;
  variant: Variant;
  lighting: Lighting;
  seed: number;
  scope: 'synthetic' | 'study';
};

const LIGHTING: Record<Lighting, readonly [number, number, number]> = {
  daylight: [1.0, 1.0, 1.0],
  'warm-lamp': [1.06, 0.98, 0.88],
  'cool-led': [0.94, 1.0, 1.06],
  dim: [0.84, 0.84, 0.86],
};
const VARIANTS: readonly Variant[] = ['tidy', 'cluttered', 'angled', 'close-up', 'wide', 'shadowed'];

export function loadSceneFixtures(path = 'fixtures/scene/fixtures.jsonl'): SceneFixture[] {
  const lines = readFileSync(path, 'utf8').split(/\r?\n/).filter((l) => l.trim().length > 0);
  const seen = new Set<string>();
  return lines.map((line, i) => {
    const row = JSON.parse(line) as SceneFixture;
    if (!row.id || seen.has(row.id)) throw new Error(`Duplicate or empty fixture id at line ${i + 1}`);
    if (!SURFACES.includes(row.surface)) throw new Error(`Invalid surface at line ${i + 1}: ${row.surface}`);
    if (!(row.lighting in LIGHTING)) throw new Error(`Invalid lighting at line ${i + 1}: ${row.lighting}`);
    if (!VARIANTS.includes(row.variant)) throw new Error(`Invalid variant at line ${i + 1}: ${row.variant}`);
    if (!Number.isInteger(row.seed)) throw new Error(`Invalid seed at line ${i + 1}`);
    seen.add(row.id);
    return row;
  });
}

function noise(seed: number, x: number, y: number): number {
  const h = Math.sin(seed * 12.9898 + x * 78.233 + y * 37.719) * 43758.5453;
  return (h - Math.floor(h) - 0.5) * 14;
}

type Rgb = readonly [number, number, number];
type SurfacePainter = (u: number, vv: number, variant: Variant, clutter: boolean) => Rgb;

const SHELF_PALETTE: readonly Rgb[] = [[205, 72, 62], [65, 145, 200], [220, 185, 70], [80, 165, 95]];

const PAINTERS: Readonly<Record<Surface, SurfacePainter>> = {
  desk: (u, vv, _variant, clutter) => {
    if (vv < 0.34) return [92, 96, 106];
    if (vv < 0.62) return clutter && Math.floor(u * 8) % 2 ? [156, 118, 86] : [82, 88, 102];
    return [186, 146, 102];
  },
  sink: (u, vv, _variant, clutter) => {
    if (vv < 0.28) return [156, 166, 176];
    if (!(u > 0.18 && u < 0.82 && vv < 0.8)) return [162, 174, 186];
    return clutter && Math.floor(u * 10) % 3 === 0 ? [185, 195, 205] : [234, 240, 246];
  },
  floor: (_u, vv, variant) => {
    const plank = Math.floor(vv * (variant === 'close-up' ? 5 : 9)) % 2 ? 9 : -9;
    return [142 + plank, 122 + plank, 98 + plank];
  },
  bed: (u, vv) => {
    if (vv < 0.3) return [94, 90, 98];
    const wave = Math.sin(u * 10) * 12 + Math.cos(vv * 8) * 10;
    return [116 + wave, 150 + wave * 0.6, 196];
  },
  shelf: (u, vv, _variant, clutter) => {
    if (Math.floor(vv * 16) % 4 === 0) return [84, 62, 42];
    return SHELF_PALETTE[Math.floor(u * (clutter ? 14 : 10)) % SHELF_PALETTE.length];
  },
};

function basePixel(surface: Surface, u: number, v: number, variant: Variant): Rgb {
  const tilt = variant === 'angled' ? (u - 0.5) * 0.08 : 0;
  const vv = Math.max(0, Math.min(1, v + tilt));
  return PAINTERS[surface](u, vv, variant, variant === 'cluttered');
}

export function renderSceneFixture(fixture: SceneFixture, width = 64, height = 48): Frame {
  const rgba = new Uint8ClampedArray(width * height * 4);
  const [lr, lg, lb] = LIGHTING[fixture.lighting];
  const shadow = fixture.variant === 'shadowed' ? 0.88 : 1.0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = basePixel(fixture.surface, x / width, y / height, fixture.variant);
      const n = noise(fixture.seed, x, y);
      const i = (y * width + x) * 4;
      rgba[i] = Math.max(0, Math.min(255, Math.round(r * lr * shadow + n)));
      rgba[i + 1] = Math.max(0, Math.min(255, Math.round(g * lg * shadow + n)));
      rgba[i + 2] = Math.max(0, Math.min(255, Math.round(b * lb * shadow + n)));
      rgba[i + 3] = 255;
    }
  }
  return { id: fixture.id, width, height, rgba, capturedAt: '2026-12-21T12:00:00Z' };
}
