import type { TransactionItem } from '../../types/contract';
import {
  buildAndromedaTxDust,
  buildTxStarGraph,
  type HudAnchor,
  type ProjectedGalaxyStar,
  type TxStarGraph,
} from './andromeda-tx-data';
import { renderAndromedaTxFrame } from './andromeda-tx-render';

export interface AndromedaTxCallbacks {
  onSelect: (id: string | null) => void;
  onHover: (id: string | null) => void;
  onHudUpdate: (anchors: HudAnchor[]) => void;
}

export interface AndromedaTxController {
  start: () => void; stop: () => void;
  setItems: (items: readonly TransactionItem[]) => void;
  setMatched: (ids: string[] | null) => void;
  setActive: (focusId: string | null, hoverId: string | null) => void;
  setPaused: (paused: boolean) => void;
  resetView: () => void;
}

export function createAndromedaTxEngine(
  canvas: HTMLCanvasElement, initialPaused: boolean, cb: AndromedaTxCallbacks,
): AndromedaTxController {
  const ctx = canvas.getContext('2d');
  const dust = buildAndromedaTxDust(2600);
  let graph: TxStarGraph = buildTxStarGraph([]);
  let matchedSet: Set<string> | null = null;
  let focusId: string | null = null, hoverId: string | null = null;
  let projected: Array<ProjectedGalaxyStar | null> = [];
  let yaw = 0.42, targetYaw = 0.42, pitch = -0.54, targetPitch = -0.54, zoom = 1.0, targetZoom = 1.0;
  let w = 640, h = 420, dpr = 1, time = 0, lastTs = 0, rafId = 0, running = false, paused = initialPaused;
  let dragging = false, moved = false, downX = 0, downY = 0, lastX = 0, lastY = 0;
  let ro: ResizeObserver | null = null;

  const activeId = () => hoverId ?? focusId;
  const cancelRaf = () => { if (rafId && typeof window !== 'undefined') { window.cancelAnimationFrame(rafId); rafId = 0; } };
  const hasDocEvents = () => typeof document !== 'undefined' && typeof document.addEventListener === 'function';

  const syncTargetForActive = () => {
    const id = activeId();
    const idx = id ? (graph.indexById.get(id) ?? -1) : -1;
    if (idx >= 0) {
      const st = graph.nodes[idx]!;
      targetYaw = Math.atan2(-st.x, st.z) + Math.PI - 0.18;
      targetZoom = 1.12;
    } else {
      targetZoom = 1.0;
    }
  };

  const draw = () => {
    if (!ctx) return;
    const res = renderAndromedaTxFrame(ctx, {
      w, h, yaw, pitch, zoom, time, dust, graph, activeId: activeId(), matchedSet,
    });
    projected = res.projected;
    cb.onHudUpdate(res.hudAnchors);
  };

  const stepPhysics = (dt: number) => {
    const on = Boolean(activeId() && graph.indexById.has(activeId()!));
    if (!dragging) {
      if (!on && !paused) {
        yaw += dt * 0.11;
        targetYaw = yaw;
      } else if (on) {
        let diff = targetYaw - yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        yaw += diff * Math.min(1, dt * 4.5);
      }
    }
    pitch += (targetPitch - pitch) * Math.min(1, dt * 5.2);
    zoom += (targetZoom - zoom) * Math.min(1, dt * 5.2);
  };

  const loop = (ts: number) => {
    if (!running || paused) return;
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts; time += dt;
    stepPhysics(dt);
    draw();
    rafId = window.requestAnimationFrame(loop);
  };

  const schedule = () => {
    const hidden = typeof document !== 'undefined' && Boolean(document.hidden);
    if (running && !paused && !rafId && !hidden) { lastTs = 0; rafId = window.requestAnimationFrame(loop); }
  };

  const pickStar = (clientX: number, clientY: number): string | null => {
    const rect = canvas.getBoundingClientRect();
    const mx = clientX - rect.left, my = clientY - rect.top;
    let best: string | null = null, bestD2 = 484;
    for (let i = 0; i < projected.length; i++) {
      const pr = projected[i];
      if (!pr) continue;
      const d2 = (pr.x - mx) ** 2 + (pr.y - my) ** 2;
      if (d2 < bestD2) { bestD2 = d2; best = graph.nodes[i]?.id ?? null; }
    }
    return best;
  };

  const resize = () => {
    if (typeof window === 'undefined') return;
    const rect = canvas.getBoundingClientRect();
    w = Math.max(260, Math.round(rect.width || canvas.clientWidth || 640));
    h = Math.max(260, Math.round(rect.height || canvas.clientHeight || 420));
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  };

  const onDown = (e: PointerEvent) => {
    dragging = true; moved = false; downX = e.clientX; downY = e.clientY; lastX = e.clientX; lastY = e.clientY;
    if (typeof canvas.setPointerCapture === 'function') canvas.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (dragging) {
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) moved = true;
      yaw += dx * 0.007; targetYaw = yaw;
      targetPitch = Math.max(-1.32, Math.min(-0.28, targetPitch + dy * 0.006));
      pitch = targetPitch;
      if (paused) draw();
      return;
    }
    const hit = pickStar(e.clientX, e.clientY);
    if (hit !== hoverId) { hoverId = hit; cb.onHover(hit); if (paused) draw(); }
  };
  const onUp = (e: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    if (!moved) cb.onSelect(pickStar(e.clientX, e.clientY));
  };
  const onLeave = () => { if (!dragging && hoverId !== null) { hoverId = null; cb.onHover(null); } };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    targetZoom = Math.max(0.68, Math.min(1.85, targetZoom - e.deltaY * 0.001));
    if (paused) { zoom = targetZoom; draw(); }
  };
  const onVis = () => { if (document.hidden) cancelRaf(); else schedule(); };

  return {
    start() {
      if (typeof window === 'undefined' || running) return;
      running = true; resize();
      if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(resize); ro.observe(canvas); }
      window.addEventListener('resize', resize);
      canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove);
      canvas.addEventListener('pointerup', onUp); canvas.addEventListener('pointerleave', onLeave);
      canvas.addEventListener('wheel', onWheel, { passive: false });
      if (hasDocEvents()) document.addEventListener('visibilitychange', onVis);
      schedule();
    },
    stop() {
      if (!running || typeof window === 'undefined') return;
      running = false; cancelRaf(); ro?.disconnect(); ro = null;
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp); canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('wheel', onWheel);
      if (hasDocEvents() && typeof document.removeEventListener === 'function') document.removeEventListener('visibilitychange', onVis);
    },
    setItems(items) { graph = buildTxStarGraph(items); syncTargetForActive(); draw(); },
    setMatched(ids) { matchedSet = ids ? new Set(ids) : null; if (paused) draw(); },
    setActive(nextFocus, nextHover) { focusId = nextFocus; hoverId = nextHover; syncTargetForActive(); if (paused) { stepPhysics(0.35); draw(); } },
    setPaused(next) { paused = next; if (paused) { cancelRaf(); draw(); } else schedule(); },
    resetView() { targetYaw = 0.42; targetPitch = -0.54; targetZoom = 1.0; if (paused) { yaw = 0.42; pitch = -0.54; zoom = 1.0; draw(); } },
  };
}
