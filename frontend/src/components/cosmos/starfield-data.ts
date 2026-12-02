export interface DustPoint {
  x: number;
  y: number;
  z: number;
  size: number;
  alpha: number;
  rgb: string;
}

export interface StarPoint {
  nx: number;
  ny: number;
  depth: number;
  size: number;
  phase: number;
  speed: number;
  flare: boolean;
  rgb: string;
}

export interface Meteor {
  x: number;
  y: number;
  vx: number;
  vy: number;
  len: number;
  life: number;
  maxLife: number;
}

export interface Ripple {
  x: number;
  y: number;
  age: number;
  maxAge: number;
  sparks: Array<{ vx: number; vy: number; size: number }>;
}

export interface ProjectedPoint {
  x: number;
  y: number;
  z: number;
  depthScale: number;
}

export function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildAndromedaDust(count = 2400): DustPoint[] {
  const rng = makeRng(20261201);
  const spiralB = 3.25;
  const armPull = 0.48;
  const roll = -0.26;
  const cosR = Math.cos(roll);
  const sinR = Math.sin(roll);
  const armPalette = ['199,231,255', '165,180,252', '139,124,246', '99,102,241'];
  const pts: DustPoint[] = [];

  for (let i = 0; i < count; i++) {
    const u1 = rng();
    const u2 = rng();
    const u3 = rng();
    const isBulge = u1 < 0.26;
    const rad = isBulge ? Math.pow(u2, 1.75) * 0.27 : 0.1 + Math.pow(u2, 1.18) * 1.02;
    const arm = (i % 2) * Math.PI + (i % 7 === 0 ? 0.42 : 0);
    const scatter = (u3 - 0.5) * (isBulge ? 6.2832 : 0.42 + rad * 0.46);
    const ang = isBulge
      ? u3 * 6.2832
      : arm + spiralB * Math.log(rad + 0.08) + armPull * Math.sin(2 * arm + rad) + scatter;
    const thick = (isBulge ? 0.17 : 0.045) * Math.exp(-rad * (isBulge ? 1.8 : 1.5));
    const x0 = rad * Math.cos(ang);
    const y0 = (rng() * 2 - 1) * thick;
    const z0 = rad * Math.sin(ang);
    const rgb = isBulge
      ? (u3 > 0.45 ? '244,242,255' : '199,231,255')
      : armPalette[Math.min(3, Math.floor((rad * 2.1 + (i % 3)) % 4))]!;
    pts.push({
      x: x0 * cosR - y0 * sinR,
      y: x0 * sinR + y0 * cosR,
      z: z0,
      size: isBulge ? 1.1 + u3 * 1.55 : 0.8 + u3 * 1.25,
      alpha: isBulge ? 0.24 + (1 - rad / 0.27) * 0.42 : 0.12 + (1 - Math.min(1, rad)) * 0.34,
      rgb,
    });
  }
  return pts;
}

export function buildStarLayers(count = 320): StarPoint[] {
  const rng = makeRng(84217);
  const colors = ['244,242,255', '199,231,255', '165,180,252'];
  const stars: StarPoint[] = [];
  for (let i = 0; i < count; i++) {
    const isFlare = i < 24;
    const tier = i % 3;
    const depth = isFlare
      ? 0.72 + rng() * 0.28
      : tier === 0 ? 0.25 + rng() * 0.2 : tier === 1 ? 0.45 + rng() * 0.3 : 0.75 + rng() * 0.25;
    stars.push({
      nx: rng(),
      ny: rng(),
      depth,
      size: isFlare ? 1.55 + rng() * 1.05 : 0.55 + depth * 1.25,
      phase: rng() * 6.2832,
      speed: 0.7 + rng() * 1.3,
      flare: isFlare,
      rgb: colors[i % colors.length]!,
    });
  }
  return stars;
}

export function project3d(
  x: number,
  y: number,
  z: number,
  cosY: number,
  sinY: number,
  cosP: number,
  sinP: number,
  scale: number,
  cx: number,
  cy: number,
): ProjectedPoint | null {
  const x1 = x * cosY + z * sinY;
  const z1 = -x * sinY + z * cosY;
  const y2 = y * cosP - z1 * sinP;
  const z2 = y * sinP + z1 * cosP + 1.85;
  if (z2 <= 0.2) return null;
  const persp = (1.85 / z2) * scale;
  return { x: cx + x1 * persp, y: cy + y2 * persp, z: z2, depthScale: persp / scale };
}

export function spawnMeteor(w: number, h: number, rng: () => number, midFlight = false): Meteor {
  const speed = 420 + rng() * 200;
  const angle = 2.42 + (rng() - 0.5) * 0.18;
  const vx = Math.cos(angle) * speed;
  const vy = Math.sin(angle) * speed;
  const maxLife = 0.9 + rng() * 0.55;
  const life = midFlight ? maxLife * 0.36 : 0;
  const x0 = w * (0.35 + rng() * 0.72);
  const y0 = h * (-0.06 + rng() * 0.35);
  return {
    x: x0 + vx * life,
    y: y0 + vy * life,
    vx,
    vy,
    len: 95 + rng() * 75,
    life,
    maxLife,
  };
}
