import {
  project3d,
  type DustPoint,
  type Meteor,
  type Ripple,
  type StarPoint,
} from './starfield-data';

export interface RenderSceneState {
  w: number; h: number; time: number; yaw: number; pitch: number;
  curX: number; curY: number; pointerActive: boolean;
  dust: DustPoint[]; stars: StarPoint[]; meteors: Meteor[]; ripples: Ripple[];
}

function strokeLine(
  ctx: CanvasRenderingContext2D,
  x1: number, y1: number, x2: number, y2: number,
  style: string | CanvasGradient, width = 0.75,
): void {
  ctx.strokeStyle = style;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function drawGlow(ctx: CanvasRenderingContext2D, w: number, h: number, cx: number, cy: number, scale: number): void {
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#070510');
  bg.addColorStop(0.52, '#05030a');
  bg.addColorStop(1, '#0b0718');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const core = ctx.createRadialGradient(cx, cy, 2, cx, cy, scale * 0.95);
  core.addColorStop(0, 'rgba(199, 231, 255, 0.24)');
  core.addColorStop(0.28, 'rgba(165, 180, 252, 0.13)');
  core.addColorStop(0.6, 'rgba(49, 46, 129, 0.09)');
  core.addColorStop(1, 'rgba(5, 3, 10, 0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, w, h);

  const neb = ctx.createRadialGradient(w * 0.12, h * 0.88, 4, w * 0.12, h * 0.88, w * 0.45);
  neb.addColorStop(0, 'rgba(139, 124, 246, 0.08)');
  neb.addColorStop(1, 'rgba(5, 3, 10, 0)');
  ctx.fillStyle = neb;
  ctx.fillRect(0, 0, w, h);
}

function drawConstellation(
  ctx: CanvasRenderingContext2D,
  active: Array<{ x: number; y: number; dist: number }>,
  mx: number, my: number, pointerActive: boolean,
): void {
  let drawn = 0;
  if (pointerActive) {
    for (let i = 0; i < active.length && drawn < 26; i++) {
      const a = active[i]!;
      if (a.dist < 165) {
        strokeLine(ctx, mx, my, a.x, a.y, `rgba(199, 231, 255, ${((1 - a.dist / 165) * 0.28).toFixed(3)})`);
        drawn++;
      }
      for (let j = i + 1; j < active.length && drawn < 26; j++) {
        const b = active[j]!;
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (a.dist < 190 && b.dist < 190 && d < 110) {
          strokeLine(ctx, a.x, a.y, b.x, b.y, `rgba(165, 180, 252, ${((1 - d / 110) * 0.16).toFixed(3)})`);
          drawn++;
        }
      }
    }
    return;
  }
  const lim = Math.min(active.length, 44);
  for (let i = 0; i < lim && drawn < 12; i++) {
    const a = active[i]!;
    for (let j = i + 1; j < lim && drawn < 12; j++) {
      const b = active[j]!;
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d < 135) {
        strokeLine(ctx, a.x, a.y, b.x, b.y, `rgba(165, 180, 252, ${((1 - d / 135) * 0.11).toFixed(3)})`);
        drawn++;
      }
    }
  }
}

function drawStarsAndLines(ctx: CanvasRenderingContext2D, s: RenderSceneState): void {
  const active: Array<{ x: number; y: number; dist: number }> = [];
  const mx = s.curX * s.w;
  const my = s.curY * s.h;

  const starLim = s.w < 600 ? Math.min(s.stars.length, 160) : s.stars.length;
  for (let i = 0; i < starLim; i++) {
    const st = s.stars[i]!;
    let sx = (st.nx * s.w + s.time * st.depth * 3.5 - (s.curX - 0.5) * st.depth * 34 + s.w * 2) % s.w;
    let sy = (st.ny * s.h - (s.curY - 0.5) * st.depth * 24 + s.h * 2) % s.h;
    const dx = mx - sx, dy = my - sy, dist = Math.hypot(dx, dy);
    let boost = 0;
    if (s.pointerActive && st.depth > 0.45 && dist < 165 && dist > 1) {
      const pull = (1 - dist / 165) * 14 * st.depth;
      sx += (dx / dist) * pull;
      sy += (dy / dist) * pull;
      boost = (1 - dist / 165) * 0.45;
    }
    const tw = 0.58 + 0.42 * Math.sin(s.time * st.speed + st.phase);
    const alpha = Math.min(0.95, (0.28 + st.depth * 0.52) * tw + boost);
    ctx.fillStyle = `rgba(${st.rgb}, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, st.size, 0, 6.2832);
    ctx.fill();

    if (st.flare) {
      const arm = st.size * 3.4 * (0.75 + tw * 0.3);
      const flareCol = `rgba(244, 242, 255, ${(alpha * 0.48).toFixed(3)})`;
      strokeLine(ctx, sx - arm, sy, sx + arm, sy, flareCol, 0.85);
      strokeLine(ctx, sx, sy - arm, sx, sy + arm, flareCol, 0.85);
    }
    if (st.depth > 0.52) active.push({ x: sx, y: sy, dist });
  }
  drawConstellation(ctx, active, mx, my, s.pointerActive);
}

function drawEffects(ctx: CanvasRenderingContext2D, meteors: Meteor[], ripples: Ripple[]): void {
  for (const m of meteors) {
    const fade = Math.sin(Math.min(1, Math.max(0, m.life / m.maxLife)) * Math.PI);
    if (fade <= 0.02) continue;
    const spd = Math.hypot(m.vx, m.vy) || 1;
    const tx = m.x - (m.vx / spd) * m.len, ty = m.y - (m.vy / spd) * m.len;
    const g = ctx.createLinearGradient(m.x, m.y, tx, ty);
    g.addColorStop(0, `rgba(244, 242, 255, ${(0.85 * fade).toFixed(3)})`);
    g.addColorStop(0.35, `rgba(199, 231, 255, ${(0.35 * fade).toFixed(3)})`);
    g.addColorStop(1, 'rgba(165, 180, 252, 0)');
    strokeLine(ctx, m.x, m.y, tx, ty, g, 1.45);
  }
  for (const r of ripples) {
    const t = r.age / r.maxAge, alpha = (1 - t) * 0.55;
    ctx.strokeStyle = `rgba(199, 231, 255, ${alpha.toFixed(3)})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(r.x, r.y, 10 + t * 58, 0, 6.2832);
    ctx.stroke();
    for (const sp of r.sparks) {
      ctx.fillStyle = `rgba(244, 242, 255, ${(alpha * 1.3).toFixed(3)})`;
      ctx.fillRect(r.x + sp.vx * r.age, r.y + sp.vy * r.age, sp.size, sp.size);
    }
  }
}

export function renderStarfieldFrame(ctx: CanvasRenderingContext2D, s: RenderSceneState): void {
  const isDesktop = s.w >= 768;
  const cx = (isDesktop ? s.w * 0.5 + Math.min(s.w * 0.23, 230) : s.w * 0.5) + (s.curX - 0.5) * 24;
  const cy = (isDesktop ? Math.min(s.h * 0.48, 370) : Math.min(s.h * 0.46, 370)) + (s.curY - 0.5) * 16;
  const scale = Math.min(s.w, s.h) * (isDesktop ? 0.64 : 0.78);
  drawGlow(ctx, s.w, s.h, cx, cy, scale);

  const cosY = Math.cos(s.yaw), sinY = Math.sin(s.yaw);
  const cosP = Math.cos(s.pitch), sinP = Math.sin(s.pitch);
  const dustLim = s.w < 600 ? Math.min(s.dust.length, 900) : s.dust.length;
  for (let i = 0; i < dustLim; i++) {
    const d = s.dust[i]!;
    const pr = project3d(d.x, d.y, d.z, cosY, sinY, cosP, sinP, scale, cx, cy);
    if (!pr) continue;
    const alpha = Math.min(0.92, d.alpha * pr.depthScale * 1.15);
    if (alpha < 0.02) continue;
    const sz = d.size * Math.min(1.5, pr.depthScale);
    ctx.fillStyle = `rgba(${d.rgb}, ${alpha.toFixed(3)})`;
    ctx.fillRect(pr.x - sz * 0.5, pr.y - sz * 0.5, sz, sz);
  }

  drawStarsAndLines(ctx, s);
  drawEffects(ctx, s.meteors, s.ripples);
  const vig = isDesktop
    ? ctx.createLinearGradient(0, 0, s.w * 0.48, 0)
    : ctx.createLinearGradient(0, 0, 0, s.h * 0.46);
  vig.addColorStop(0, 'rgba(5, 3, 10, 0.44)');
  vig.addColorStop(1, 'rgba(5, 3, 10, 0)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, isDesktop ? s.w * 0.48 : s.w, isDesktop ? s.h : s.h * 0.46);
}
