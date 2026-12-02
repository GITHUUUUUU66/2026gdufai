import { makeRng } from './starfield-data';

export interface StarBarDay {
  period: string; count: number; expenseCents: number; incomeCents: number; isToday: boolean;
}
export interface RecordingStarbarController {
  start: () => void; stop: () => void; setDays: (days: StarBarDay[]) => void;
  setActive: (index: number | null) => void; setPaused: (paused: boolean) => void;
}
interface BarParticle {
  col: number; xOff: number; yPhase: number; speed: number;
  sway: number; size: number; alpha: number; rgb: string; dormant: boolean;
}

export function createRecordingStarbarEngine(
  canvas: HTMLCanvasElement, initialPaused: boolean,
  onHover: (index: number | null) => void, onSelect: (index: number) => void,
): RecordingStarbarController {
  const ctx = canvas.getContext('2d');
  const rng = makeRng(20261202);
  const palette = ['244,242,255', '199,231,255', '165,180,252', '139,124,246'];
  const bgDust = Array.from({ length: 64 }, () => ({
    nx: rng(), ny: rng(), size: 0.6 + rng() * 1.1, phase: rng() * 6.2832, alpha: 0.14 + rng() * 0.35,
  }));
  const particles: BarParticle[] = [];
  for (let col = 0; col < 7; col++) {
    for (let i = 0; i < 72; i++) {
      particles.push({
        col, xOff: (rng() - 0.5) * 0.92, yPhase: rng(), speed: 0.14 + rng() * 0.24,
        sway: rng() * 6.2832, size: 0.9 + rng() * 1.45, alpha: 0.35 + rng() * 0.55,
        rgb: palette[i % palette.length]!, dormant: i >= 22,
      });
    }
  }
  let days: StarBarDay[] = [], activeIndex: number | null = null, paused = initialPaused;
  let w = 640, h = 176, dpr = 1, time = 0, lastTs = 0, rafId = 0, running = false;
  let ro: ResizeObserver | null = null;

  const line = (x1: number, y1: number, x2: number, y2: number, style: string, width = 1) => {
    if (!ctx) return;
    ctx.strokeStyle = style; ctx.lineWidth = width;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  };
  const dot = (x: number, y: number, r: number, style: string, fill = false) => {
    if (!ctx) return;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832);
    if (fill) { ctx.fillStyle = style; ctx.fill(); }
    else { ctx.strokeStyle = style; ctx.lineWidth = 1; ctx.stroke(); }
  };
  const cancelRaf = () => {
    if (rafId && typeof window !== 'undefined') { window.cancelAnimationFrame(rafId); rafId = 0; }
  };

  const drawFrame = () => {
    if (!ctx) return;
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#070510'); bg.addColorStop(0.55, '#05030a'); bg.addColorStop(1, '#0b0718');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);

    const baseY = h - 18, maxBarH = Math.max(44, h - 44);
    for (let g = 0; g < 3; g++) {
      const gy = Math.round(baseY - ((g + 1) / 3) * maxBarH) + 0.5;
      line(8, gy, w - 8, gy, 'rgba(244, 242, 255, 0.05)');
    }
    for (const d of bgDust) {
      const tw = 0.65 + 0.35 * Math.sin(time * 1.1 + d.phase);
      ctx.fillStyle = `rgba(199, 231, 255, ${(d.alpha * tw).toFixed(3)})`;
      ctx.fillRect(d.nx * w, d.ny * h, d.size, d.size);
    }

    const colW = w / 7, barW = Math.min(colW * 0.56, 40);
    const maxCount = Math.max(1, ...days.map(d => d.count));
    const peaks: Array<{ x: number; y: number; lit: boolean }> = [];

    for (let col = 0; col < 7; col++) {
      const day = days[col], cx = (col + 0.5) * colW;
      const lit = Boolean(day && day.count > 0), isActive = activeIndex === col;
      const ratio = lit ? Math.max(0.4, Math.min(1, 0.34 + 0.66 * (day!.count / maxCount))) : 0.15;
      const barH = maxBarH * ratio, topY = baseY - barH;
      peaks.push({ x: cx, y: topY, lit });

      if (isActive) {
        const beam = ctx.createLinearGradient(cx, 8, cx, baseY);
        beam.addColorStop(0, 'rgba(199, 231, 255, 0.02)'); beam.addColorStop(1, 'rgba(165, 180, 252, 0.14)');
        ctx.fillStyle = beam; ctx.fillRect(cx - barW * 0.68, 8, barW * 1.36, baseY - 8);
      }
      if (lit) {
        const colGrad = ctx.createLinearGradient(0, topY, 0, baseY);
        colGrad.addColorStop(0, isActive ? 'rgba(199, 231, 255, 0.36)' : 'rgba(199, 231, 255, 0.26)');
        colGrad.addColorStop(0.55, 'rgba(165, 180, 252, 0.12)');
        colGrad.addColorStop(1, 'rgba(49, 46, 129, 0.04)');
        ctx.fillStyle = colGrad; ctx.fillRect(cx - barW * 0.5, topY, barW, barH);
        ctx.fillStyle = 'rgba(244, 242, 255, 0.45)'; ctx.fillRect(cx - barW * 0.5, topY, barW, 1);
      } else {
        line(cx, 18, cx, baseY, day?.isToday ? 'rgba(199, 231, 255, 0.18)' : 'rgba(244, 242, 255, 0.07)');
      }

      for (const p of particles) {
        if (p.col !== col || (!lit && p.dormant)) continue;
        const prog = (p.yPhase + time * (lit ? p.speed : p.speed * 0.35)) % 1;
        const py = baseY - prog * barH;
        const px = cx + p.xOff * barW * 0.5 + Math.sin(time * 1.4 + p.sway + prog * 4) * (lit ? 2.4 : 1.3);
        const a = (lit ? p.alpha : p.alpha * 0.38) * (0.45 + 0.55 * Math.sin(prog * Math.PI)) * (isActive ? 1.25 : 1);
        ctx.fillStyle = `rgba(${lit ? p.rgb : '158,149,184'}, ${Math.min(0.95, a).toFixed(3)})`;
        ctx.fillRect(px - p.size * 0.5, py - p.size * 0.5, p.size, p.size);
      }

      if (lit) {
        const arm = isActive ? 7.5 : 5.5;
        line(cx - arm, topY, cx + arm, topY, 'rgba(244, 242, 255, 0.78)');
        line(cx, topY - arm, cx, topY + arm, 'rgba(244, 242, 255, 0.78)');
        dot(cx, topY, isActive ? 3.2 : 2.4, 'rgba(199, 231, 255, 0.95)', true);
      } else {
        dot(cx, baseY - 2, isActive ? 4 : 2.8, day?.isToday ? 'rgba(199, 231, 255, 0.48)' : 'rgba(165, 180, 252, 0.24)');
      }
      if (isActive) {
        dot(cx, lit ? topY : baseY - 2, 7.5, `rgba(199, 231, 255, ${(0.45 + 0.25 * Math.sin(time * 4)).toFixed(3)})`);
      }
    }

    for (let i = 0; i < peaks.length - 1; i++) {
      const a = peaks[i]!, b = peaks[i + 1]!;
      line(a.x, a.y, b.x, b.y, a.lit && b.lit ? 'rgba(199, 231, 255, 0.52)' : 'rgba(165, 180, 252, 0.22)', a.lit && b.lit ? 1.2 : 0.8);
    }
  };

  const resize = () => {
    if (typeof window === 'undefined') return;
    const rect = canvas.getBoundingClientRect();
    w = Math.max(260, Math.round(rect.width || canvas.clientWidth || 640));
    h = Math.max(120, Math.round(rect.height || canvas.clientHeight || 176));
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawFrame();
  };
  const loop = (ts: number) => {
    if (!running || paused) return;
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts; time += dt; drawFrame();
    rafId = window.requestAnimationFrame(loop);
  };
  const schedule = () => {
    if (running && !paused && !rafId && !document.hidden) { lastTs = 0; rafId = window.requestAnimationFrame(loop); }
  };
  const colAt = (ev: PointerEvent | MouseEvent) => {
    const r = canvas.getBoundingClientRect();
    return Math.max(0, Math.min(6, Math.floor(((ev.clientX - r.left) / Math.max(1, r.width)) * 7)));
  };
  const onMove = (ev: PointerEvent) => onHover(colAt(ev));
  const onLeave = () => onHover(null);
  const onClick = (ev: MouseEvent) => onSelect(colAt(ev));
  const onVis = () => { if (document.hidden) cancelRaf(); else schedule(); };

  return {
    start() {
      if (typeof window === 'undefined' || running) return;
      running = true; resize();
      if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(resize); ro.observe(canvas); }
      window.addEventListener('resize', resize);
      canvas.addEventListener('pointermove', onMove);
      canvas.addEventListener('pointerleave', onLeave);
      canvas.addEventListener('click', onClick);
      document.addEventListener('visibilitychange', onVis);
      schedule();
    },
    stop() {
      if (!running || typeof window === 'undefined') return;
      running = false; cancelRaf(); ro?.disconnect(); ro = null;
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('click', onClick);
      document.removeEventListener('visibilitychange', onVis);
    },
    setDays(next) { days = next; drawFrame(); },
    setActive(idx) { activeIndex = idx; if (paused) drawFrame(); },
    setPaused(next) { paused = next; if (paused) { cancelRaf(); drawFrame(); } else schedule(); },
  };
}
