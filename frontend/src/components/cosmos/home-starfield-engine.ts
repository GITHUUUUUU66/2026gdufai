import {
  buildAndromedaDust,
  buildStarLayers,
  makeRng,
  spawnMeteor,
  type Meteor,
  type Ripple,
} from './starfield-data';
import { renderStarfieldFrame } from './home-starfield-render';

export interface HomeStarfieldController {
  start: () => void;
  stop: () => void;
  setPaused: (paused: boolean) => void;
}

export function createHomeStarfieldEngine(
  canvas: HTMLCanvasElement,
  initialPaused: boolean,
): HomeStarfieldController {
  const ctx = canvas.getContext('2d');
  const dust = buildAndromedaDust(2400);
  const stars = buildStarLayers(320);
  const rng = makeRng(99173);
  const meteors: Meteor[] = [];
  const ripples: Ripple[] = [];

  let w = 1280, h = 800, dpr = 1;
  let yaw = 0.42, pitch = 1.02;
  let px = 0.5, py = 0.5, curX = 0.5, curY = 0.5;
  let pointerActive = false, dragging = false, dragMoved = false;
  let lastX = 0, lastY = 0;
  let paused = initialPaused, rafId = 0, lastTs = 0, time = 0, running = false;

  const drawFrame = () => {
    if (!ctx) return;
    renderStarfieldFrame(ctx, {
      w, h, time, yaw, pitch, curX, curY, pointerActive, dust, stars, meteors, ripples,
    });
  };

  const cancelRaf = () => {
    if (rafId && typeof window !== 'undefined') {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  const step = (dt: number) => {
    time += dt;
    if (!dragging) yaw += 0.00055 * (dt * 60);
    curX += (px - curX) * 0.08;
    curY += (py - curY) * 0.08;
    for (let i = 0; i < meteors.length; i++) {
      const m = meteors[i]!;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.life += dt;
      if (m.life >= m.maxLife) meteors[i] = spawnMeteor(w, h, rng, false);
    }
    for (let i = ripples.length - 1; i >= 0; i--) {
      const r = ripples[i]!;
      r.age += dt;
      if (r.age >= r.maxAge) ripples.splice(i, 1);
    }
  };

  const loop = (ts: number) => {
    if (!running || paused) return;
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    step(dt);
    drawFrame();
    rafId = window.requestAnimationFrame(loop);
  };

  const schedule = () => {
    if (running && !paused && !rafId && !document.hidden) {
      lastTs = 0;
      rafId = window.requestAnimationFrame(loop);
    }
  };

  const resize = () => {
    if (typeof window === 'undefined') return;
    w = Math.max(320, window.innerWidth);
    h = Math.max(320, window.innerHeight);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!meteors.length) {
      for (let i = 0; i < 3; i++) meteors.push(spawnMeteor(w, h, rng, i === 0));
    }
    drawFrame();
  };

  const onMove = (ev: PointerEvent) => {
    px = ev.clientX / Math.max(1, w);
    py = ev.clientY / Math.max(1, h);
    pointerActive = true;
    if (!dragging) return;
    const dx = ev.clientX - lastX;
    const dy = ev.clientY - lastY;
    if (Math.hypot(dx, dy) > 2) dragMoved = true;
    lastX = ev.clientX;
    lastY = ev.clientY;
    yaw += dx * 0.0055;
    pitch = Math.min(1.38, Math.max(0.35, pitch + dy * 0.0045));
    if (paused) drawFrame();
  };

  const onDown = (ev: PointerEvent) => {
    if (ev.target instanceof Element && ev.target.closest('a,button,summary,details,input,select,textarea,nav')) {
      return;
    }
    dragging = true;
    dragMoved = false;
    lastX = ev.clientX;
    lastY = ev.clientY;
  };

  const onUp = (ev: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    if (!dragMoved && !paused) {
      const sparks = Array.from({ length: 18 }, (_, k) => {
        const a = (k / 18) * 6.2832 + rng() * 0.3;
        const v = 45 + rng() * 85;
        return { vx: Math.cos(a) * v, vy: Math.sin(a) * v, size: 1.2 + rng() * 1.4 };
      });
      ripples.push({ x: ev.clientX, y: ev.clientY, age: 0, maxAge: 0.52, sparks });
    }
  };

  const onVis = () => {
    if (document.hidden) cancelRaf();
    else schedule();
  };

  return {
    start() {
      if (typeof window === 'undefined' || running) return;
      running = true;
      resize();
      window.addEventListener('resize', resize);
      window.addEventListener('pointermove', onMove, { passive: true });
      window.addEventListener('pointerdown', onDown, { passive: true });
      window.addEventListener('pointerup', onUp, { passive: true });
      window.addEventListener('pointercancel', onUp, { passive: true });
      document.addEventListener('visibilitychange', onVis);
      schedule();
    },
    stop() {
      if (!running || typeof window === 'undefined') return;
      running = false;
      cancelRaf();
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      document.removeEventListener('visibilitychange', onVis);
    },
    setPaused(next: boolean) {
      paused = next;
      if (paused) {
        cancelRaf();
        drawFrame();
      } else {
        schedule();
      }
    },
  };
}
