import {
  projectGalaxyPoint,
  type GalaxyDust,
  type HudAnchor,
  type ProjectedGalaxyStar,
  type TxStarGraph,
} from './andromeda-tx-data';

export interface AndromedaRenderState {
  w: number; h: number; yaw: number; pitch: number; zoom: number; time: number;
  dust: GalaxyDust[]; graph: TxStarGraph; activeId: string | null; matchedSet: Set<string> | null;
}

function strokeLine(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, style: string, width = 1): void {
  ctx.strokeStyle = style; ctx.lineWidth = width;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
}

function drawBackdrop(
  ctx: CanvasRenderingContext2D, w: number, h: number,
  core: ProjectedGalaxyStar | null, scale: number, hasFocus: boolean,
): void {
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#070510'); bg.addColorStop(0.54, '#05030a'); bg.addColorStop(1, '#0b0718');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  if (!core) return;
  const cg = ctx.createRadialGradient(core.x, core.y, 2, core.x, core.y, scale * 0.82);
  cg.addColorStop(0, hasFocus ? 'rgba(244,242,255,0.22)' : 'rgba(244,242,255,0.34)');
  cg.addColorStop(0.32, hasFocus ? 'rgba(165,180,252,0.12)' : 'rgba(165,180,252,0.2)');
  cg.addColorStop(0.7, 'rgba(49,46,129,0.11)');
  cg.addColorStop(1, 'rgba(5,3,10,0)');
  ctx.fillStyle = cg; ctx.fillRect(0, 0, w, h);
}

function buildHudAnchors(
  graph: TxStarGraph, projected: Array<ProjectedGalaxyStar | null>,
  focusIdx: number, nearSet: Set<number>, matchedSet: Set<string> | null,
  w: number, h: number,
): HudAnchor[] {
  const anchors: HudAnchor[] = [];
  const inPod = (x: number, y: number) => focusIdx >= 0 && x > w - 265 && y > h - 160;
  const fits = (x: number, y: number, kind: HudAnchor['kind']) =>
    x > 36 && x < w - 85 && y > 56 && y < h - 42 && !inPod(x, y)
    && anchors.every(a => Math.hypot(a.x - x, a.y - y) >= (kind === 'match' ? 32 : 54) || Math.abs(a.y - y) >= 28);
  const pushNode = (idx: number, isFocus: boolean, kind: HudAnchor['kind']) => {
    const pr = projected[idx], nd = graph.nodes[idx];
    if (!pr || !nd) return;
    if (kind === 'match' && (pr.x < 24 || pr.x > w - 80 || pr.y < 46 || pr.y > h - 42)) return;
    if (!isFocus && kind !== 'match' && !fits(pr.x, pr.y, kind)) return;
    if (isFocus && (pr.x < 24 || pr.x > w - 40 || pr.y < 52 || pr.y > h - 38)) return;
    anchors.push({ id: nd.id, label: nd.label, sub: nd.amountText, x: pr.x, y: pr.y, isFocus, kind, rgb: nd.rgb });
  };

  if (focusIdx >= 0) {
    pushNode(focusIdx, true, 'focus');
    const isPair = (i: number) =>
      graph.nodes[focusIdx]?.matchedId === graph.nodes[i]?.id
      || graph.nodes[i]?.matchedId === graph.nodes[focusIdx]?.id;
    const nbrs = [...(graph.adj[focusIdx] ?? [])].sort((a, b) =>
      (isPair(b) ? 1 : 0) - (isPair(a) ? 1 : 0) || (graph.nodes[b]!.weight - graph.nodes[a]!.weight),
    );
    for (const ni of nbrs) {
      if (anchors.length >= 5) break;
      if (nearSet.has(ni)) pushNode(ni, false, isPair(ni) ? 'match' : 'neighbor');
    }
    return anchors;
  }

  const ranked = graph.nodes
    .map((n, i) => ({ i, w: n.weight + (n.matchedId ? 0.25 : 0), hit: !matchedSet || matchedSet.has(n.id) }))
    .filter(r => r.hit).sort((a, b) => b.w - a.w);
  for (const r of ranked) {
    if (anchors.length >= 3) break;
    pushNode(r.i, false, 'panorama');
  }
  return anchors;
}

export function renderAndromedaTxFrame(
  ctx: CanvasRenderingContext2D, s: AndromedaRenderState,
): { projected: Array<ProjectedGalaxyStar | null>; hudAnchors: HudAnchor[] } {
  const cosY = Math.cos(s.yaw), sinY = Math.sin(s.yaw);
  const cosP = Math.cos(s.pitch), sinP = Math.sin(s.pitch);
  const focusIdx = s.activeId ? (s.graph.indexById.get(s.activeId) ?? -1) : -1;
  const hasFocus = focusIdx >= 0;
  const scale = Math.min(s.w, s.h) * (hasFocus ? 0.48 : 0.51) * s.zoom;
  const cx = s.w * (hasFocus ? 0.46 : 0.5), cy = s.h * (hasFocus ? 0.53 : 0.5);

  drawBackdrop(ctx, s.w, s.h, projectGalaxyPoint(0, 0, 0, cosY, sinY, cosP, sinP, scale, cx, cy), scale, hasFocus);

  const dustDim = hasFocus ? 0.62 : 1.0;
  const dustLim = s.w < 600 ? Math.min(s.dust.length, 960) : s.dust.length;
  for (let i = 0; i < dustLim; i++) {
    const d = s.dust[i]!;
    const pr = projectGalaxyPoint(d.x, d.y, d.z, cosY, sinY, cosP, sinP, scale, cx, cy);
    if (!pr) continue;
    const a = d.alpha * dustDim * pr.depthScale;
    if (a < 0.015) continue;
    const sz = d.size * Math.min(1.6, pr.depthScale);
    ctx.fillStyle = `rgba(${d.rgb}, ${Math.min(0.92, a).toFixed(3)})`;
    ctx.fillRect(pr.x - sz * 0.5, pr.y - sz * 0.5, sz, sz);
  }

  const projected = s.graph.nodes.map(nd =>
    projectGalaxyPoint(nd.x, nd.y, nd.z, cosY, sinY, cosP, sinP, scale, cx, cy),
  );
  const nearSet = new Set<number>();
  if (hasFocus) {
    nearSet.add(focusIdx);
    for (const n of s.graph.adj[focusIdx] ?? []) nearSet.add(n);
  }

  ctx.strokeStyle = `rgba(165,180,252,${hasFocus ? '0.06' : '0.16'})`;
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  for (const e of s.graph.edges) {
    const a = projected[e.from], b = projected[e.to];
    if (!a || !b) continue;
    ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
  }
  ctx.stroke();

  for (let i = 0; i < s.graph.nodes.length; i++) {
    if (hasFocus && nearSet.has(i)) continue;
    const pr = projected[i], nd = s.graph.nodes[i]!;
    if (!pr) continue;
    const isHit = !s.matchedSet || s.matchedSet.has(nd.id);
    const alpha = Math.min(0.96, (0.46 + nd.weight * 0.5) * pr.depthScale * (hasFocus ? 0.42 : 1) * (isHit ? 1 : 0.22));
    const r = (2.4 + nd.weight * 2.8) * Math.min(1.35, pr.depthScale);
    if (isHit && !hasFocus) {
      ctx.fillStyle = `rgba(${nd.rgb}, ${(alpha * 0.24).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(pr.x, pr.y, r * 2.3, 0, 6.2832); ctx.fill();
    }
    ctx.fillStyle = `rgba(${nd.rgb}, ${alpha.toFixed(3)})`;
    ctx.beginPath(); ctx.arc(pr.x, pr.y, r, 0, 6.2832); ctx.fill();
  }

  if (hasFocus) {
    const fPr = projected[focusIdx], fNd = s.graph.nodes[focusIdx]!;
    for (const ni of s.graph.adj[focusIdx] ?? []) {
      const nPr = projected[ni], nNd = s.graph.nodes[ni]!;
      if (!fPr || !nPr) continue;
      const isMatch = fNd.matchedId === nNd.id || nNd.matchedId === fNd.id;
      const mx = (fPr.x + nPr.x) * 0.5, my = (fPr.y + nPr.y) * 0.5 - 20;
      const grad = ctx.createLinearGradient(fPr.x, fPr.y, nPr.x, nPr.y);
      grad.addColorStop(0, `rgba(${fNd.rgb}, ${isMatch ? '0.94' : '0.78'})`);
      grad.addColorStop(1, `rgba(${nNd.rgb}, ${isMatch ? '0.88' : '0.45'})`);
      ctx.strokeStyle = grad; ctx.lineWidth = isMatch ? 2.1 : 1.3;
      ctx.beginPath(); ctx.moveTo(fPr.x, fPr.y); ctx.quadraticCurveTo(mx, my, nPr.x, nPr.y); ctx.stroke();
    }
    for (const idx of nearSet) {
      const pr = projected[idx], nd = s.graph.nodes[idx]!;
      if (!pr) continue;
      const isFocus = idx === focusIdx, ds = Math.min(1.4, Math.max(0.75, pr.depthScale));
      const r = (isFocus ? 5.2 + nd.weight * 2.8 : 3.2 + nd.weight * 1.8) * ds;
      const ringR = (isFocus ? 14 + Math.sin(s.time * 2.6) * 2.4 : 8.2) * ds;
      if (isFocus) {
        const rg = ctx.createRadialGradient(pr.x, pr.y, 0, pr.x, pr.y, 36 * ds);
        rg.addColorStop(0, `rgba(${nd.rgb}, 0.42)`); rg.addColorStop(1, `rgba(${nd.rgb}, 0)`);
        ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(pr.x, pr.y, 36 * ds, 0, 6.2832); ctx.fill();
        strokeLine(ctx, pr.x - 11 * ds, pr.y, pr.x + 11 * ds, pr.y, 'rgba(244,242,255,0.8)', 1.1);
        strokeLine(ctx, pr.x, pr.y - 11 * ds, pr.x, pr.y + 11 * ds, 'rgba(244,242,255,0.8)', 1.1);
      }
      ctx.strokeStyle = `rgba(${nd.rgb}, ${isFocus ? '0.9' : '0.62'})`; ctx.lineWidth = isFocus ? 1.6 : 1.1;
      ctx.beginPath(); ctx.arc(pr.x, pr.y, ringR, 0, 6.2832); ctx.stroke();
      ctx.fillStyle = `rgba(${nd.rgb}, 0.98)`;
      ctx.beginPath(); ctx.arc(pr.x, pr.y, r, 0, 6.2832); ctx.fill();
    }
  }

  return { projected, hudAnchors: buildHudAnchors(s.graph, projected, focusIdx, nearSet, s.matchedSet, s.w, s.h) };
}
