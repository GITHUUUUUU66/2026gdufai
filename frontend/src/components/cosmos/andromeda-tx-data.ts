import type { TransactionItem } from '../../types/contract';
import { formatMerchantDisplay } from '../../utils/merchant';
import { formatCents } from '../../utils/money';
import { makeRng } from './starfield-data';

export interface GalaxyDust {
  x: number; y: number; z: number; size: number; alpha: number; rgb: string;
}

export interface TxStarNode {
  id: string; label: string; categoryName: string; amountText: string; date: string;
  direction: 'expense' | 'income'; entryType: 'normal' | 'refund' | 'repayment' | 'loan';
  x: number; y: number; z: number; weight: number; rgb: string; matchedId: string | null;
}

export interface TxStarEdge {
  from: number; to: number; kind: 'match' | 'category' | 'date';
}

export interface TxStarGraph {
  nodes: TxStarNode[]; indexById: Map<string, number>; edges: TxStarEdge[]; adj: number[][];
}

export interface HudAnchor {
  id: string; label: string; sub: string; x: number; y: number;
  isFocus: boolean; kind: 'focus' | 'match' | 'neighbor' | 'panorama'; rgb: string;
}

export interface ProjectedGalaxyStar {
  x: number; y: number; z: number; depthScale: number;
}

function hashUnit(seedStr: string, salt = 0): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

export function projectGalaxyPoint(
  x: number, y: number, z: number,
  cosY: number, sinY: number, cosP: number, sinP: number,
  scale: number, cx: number, cy: number, fov = 2.4,
): ProjectedGalaxyStar | null {
  const x1 = x * cosY + z * sinY;
  const z1 = -x * sinY + z * cosY;
  const y2 = y * cosP - z1 * sinP;
  const z2 = y * sinP + z1 * cosP + fov;
  if (z2 <= 0.18) return null;
  const persp = (fov / z2) * scale;
  return { x: cx + x1 * persp, y: cy + y2 * persp, z: z2, depthScale: persp / scale };
}

/** 生成 2600 颗仙女座双对数旋臂 + 银核椭球星尘。 */
export function buildAndromedaTxDust(count = 2600): GalaxyDust[] {
  const rng = makeRng(20261203);
  const spiralB = 3.35, armPull = 0.46, roll = -0.14;
  const cosR = Math.cos(roll), sinR = Math.sin(roll);
  const armPalette = ['199,231,255', '165,180,252', '139,124,246', '99,102,241'];
  const dust: GalaxyDust[] = [];

  for (let i = 0; i < count; i++) {
    const u1 = rng(), u2 = rng(), u3 = rng();
    const isBulge = u1 < 0.25;
    const rad = isBulge ? Math.pow(u2, 1.78) * 0.26 : 0.11 + Math.pow(u2, 1.16) * 1.04;
    const arm = (i % 2) * Math.PI;
    const scatter = (u3 - 0.5) * (isBulge ? 6.2832 : 0.46 + rad * 0.42);
    const ang = isBulge
      ? u3 * 6.2832
      : arm + spiralB * Math.log(rad + 0.08) + armPull * Math.sin(2 * arm + rad) + scatter;
    const thick = (isBulge ? 0.14 : 0.036) * Math.exp(-rad * (isBulge ? 1.85 : 1.6));
    const x0 = rad * Math.cos(ang), y0 = (rng() * 2 - 1) * thick, z0 = rad * Math.sin(ang);
    const rgb = isBulge
      ? (u3 > 0.86 ? '242,200,121' : u3 > 0.4 ? '244,242,255' : '199,231,255')
      : armPalette[Math.min(3, Math.floor((rad * 2.2 + (i % 3)) % 4))]!;
    dust.push({
      x: x0 * cosR - y0 * sinR, y: x0 * sinR + y0 * cosR, z: z0,
      size: isBulge ? 1.25 + u3 * 1.6 : 0.9 + u3 * 1.35,
      alpha: isBulge ? 0.34 + (1 - rad / 0.26) * 0.44 : 0.16 + (1 - Math.min(1, rad)) * 0.38,
      rgb,
    });
  }
  return dust;
}

/** 将账单列表确定性映射到 3D 仙女座星系并构建关联边（配对 > 同类 > 同日）。 */
export function buildTxStarGraph(items: readonly TransactionItem[]): TxStarGraph {
  const spiralB = 3.35, armPull = 0.46, roll = -0.14;
  const cosR = Math.cos(roll), sinR = Math.sin(roll);
  const nodes: TxStarNode[] = [];
  const indexById = new Map<string, number>();

  for (let i = 0; i < items.length; i++) {
    const tx = items[i]!;
    const entryType = tx.entryType ?? 'normal';
    const logAmt = Math.log10(Math.max(100, tx.amountCents));
    const weight = Math.max(0.22, Math.min(1, (logAmt - 2) / 4.2 + 0.22));
    const catId = tx.category?.id ?? 8;
    const h1 = hashUnit(tx.id, 11), h2 = hashUnit(tx.id, 37), h3 = hashUnit(tx.id, 73);
    const arm = (catId % 2) * Math.PI + ((catId % 5) - 2) * 0.24;
    const rad = Math.max(0.18, Math.min(0.98, 0.94 - weight * 0.62 + (h1 - 0.5) * 0.16));
    const ang = arm + spiralB * Math.log(rad + 0.08) + armPull * Math.sin(2 * arm + rad) + (h2 - 0.5) * 0.38;
    const x0 = rad * Math.cos(ang), y0 = (h3 - 0.5) * 0.12, z0 = rad * Math.sin(ang);
    const rgb = entryType !== 'normal'
      ? '242,200,121'
      : tx.direction === 'income'
        ? '125,226,176'
        : catId % 2 === 0 ? '165,180,252' : '199,231,255';
    const sign = tx.direction === 'income' ? '+' : '-';
    indexById.set(tx.id, i);
    nodes.push({
      id: tx.id, label: formatMerchantDisplay(tx).label,
      categoryName: tx.category?.name ?? '未分类',
      amountText: `${sign}${formatCents(tx.amountCents)}`,
      date: tx.occurredDate, direction: tx.direction, entryType,
      x: x0 * cosR - y0 * sinR, y: x0 * sinR + y0 * cosR, z: z0,
      weight, rgb, matchedId: tx.matchedTransactionId ?? null,
    });
  }

  const edges: TxStarEdge[] = [];
  const adj: number[][] = Array.from({ length: nodes.length }, () => []);
  const edgeKeys = new Set<string>();
  const link = (a: number, b: number, kind: TxStarEdge['kind']) => {
    if (a === b || a < 0 || b < 0) return;
    const key = a < b ? `${a}:${b}` : `${b}:${a}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({ from: a, to: b, kind });
    adj[a]!.push(b);
    adj[b]!.push(a);
  };

  for (let i = 0; i < items.length; i++) {
    const mid = items[i]!.matchedTransactionId;
    if (mid && indexById.has(mid)) link(i, indexById.get(mid)!, 'match');
  }
  const byCat = new Map<number, number[]>();
  const byDate = new Map<string, number[]>();
  for (let i = 0; i < items.length; i++) {
    const cid = items[i]!.category?.id ?? 0;
    (byCat.get(cid) ?? byCat.set(cid, []).get(cid)!).push(i);
    const d = items[i]!.occurredDate;
    (byDate.get(d) ?? byDate.set(d, []).get(d)!).push(i);
  }
  for (const list of byCat.values()) {
    for (let k = 0; k < list.length - 1; k++) link(list[k]!, list[k + 1]!, 'category');
  }
  for (const list of byDate.values()) {
    for (let k = 0; k < list.length - 1; k++) {
      if (adj[list[k]!]!.length < 3 || adj[list[k + 1]!]!.length < 3) link(list[k]!, list[k + 1]!, 'date');
    }
  }
  return { nodes, indexById, edges, adj };
}
