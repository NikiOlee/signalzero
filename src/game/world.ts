import * as THREE from 'three';
import type { VisibilityController } from './visibility';

export interface ObstacleBox {
  min: THREE.Vector3;
  max: THREE.Vector3;
  mesh?: THREE.Mesh;
  kind?: 'structure' | 'rock';
  rockX?: number;
  rockZ?: number;
  rockRadius?: number;
  _s?: number;
}

export interface WorldHit {
  point: THREE.Vector3;
  normal: THREE.Vector3;
  kind: 'ground' | 'obstacle';
  obstacle: ObstacleBox | null;
  t: number;
  dist?: number;
}

export interface GameWorld {
  id: string;
  name: string;
  size: number;
  limit: number;
  heightAt: (x: number, z: number) => number;
  normalAt: (x: number, z: number, out?: THREE.Vector3) => THREE.Vector3;
  obstacles: ObstacleBox[];
  segmentHit: (a: THREE.Vector3, b: THREE.Vector3, step?: number) => WorldHit | null;
  raycast: (origin: THREE.Vector3, dir: THREE.Vector3, maxDist?: number) => WorldHit | null;
  nearby: (x: number, z: number, r: number) => ObstacleBox[];
  update: (camPos: THREE.Vector3, focus: THREE.Vector3, dt?: number, vis?: VisibilityController) => void;
  sun: THREE.DirectionalLight;
  terrain: THREE.Mesh;
  createEnvironment: (renderer: THREE.WebGLRenderer) => void;
  dispose: () => void;
  setGrass: (density: number) => void;
  fogColor: number;
  fogNear: number;
  fogFar: number;
  background: number;
  exposure: number;
  grade: { sat: number; tint: [number, number, number] };
  spawnPlayer: { x: number; z: number; heading: number };
  spawnA: (i: number) => { x: number; z: number; heading: number };
  spawnB: (i: number) => { x: number; z: number; heading: number };
  objectives: Array<{ x: number; z: number }>;
  objJitter: number;
}

export function hash2(ix: number, iz: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

function vnoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  const u = fade(fx);
  const v = fade(fz);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x: number, z: number, oct: number): number {
  let s = 0;
  let a = 0.5;
  let f = 1;
  let n = 0;
  for (let i = 0; i < oct; i++) {
    s += a * vnoise(x * f, z * f);
    n += a;
    a *= 0.5;
    f *= 2.03;
  }
  return s / n;
}

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function mulberry32(a: number): () => number {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

const AXES = ['x', 'y', 'z'] as const;

function rayBox(
  o: THREE.Vector3,
  d: THREE.Vector3,
  len: number,
  box: ObstacleBox,
  outNormal: THREE.Vector3,
): number | null {
  let tmin = 0;
  let tmax = len;
  let nAxis: 'x' | 'y' | 'z' | '' = '';
  let nSign = 0;
  for (let i = 0; i < 3; i++) {
    const k = AXES[i];
    const oo = o[k];
    const dd = d[k];
    if (Math.abs(dd) < 1e-9) {
      if (oo < box.min[k] || oo > box.max[k]) return null;
      continue;
    }
    let t1 = (box.min[k] - oo) / dd;
    let t2 = (box.max[k] - oo) / dd;
    let sign = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      sign = 1;
    }
    if (t1 > tmin) {
      tmin = t1;
      nAxis = k;
      nSign = sign;
    }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  outNormal.set(0, nAxis ? 0 : 1, 0);
  if (nAxis) outNormal[nAxis] = nSign;
  return tmin;
}

export function makeQueries(
  obstacles: ObstacleBox[],
  hFn: (x: number, z: number) => number,
  nFn: (x: number, z: number, out?: THREE.Vector3) => THREE.Vector3,
) {
  const _dir = new THREE.Vector3();
  const _p = new THREE.Vector3();
  const _ra = new THREE.Vector3();
  const _rb = new THREE.Vector3();
  const _tmpN = new THREE.Vector3();
  const _bestN = new THREE.Vector3();
  const CELL = 24;
  const grid = new Map<number, ObstacleBox[]>();
  const out: ObstacleBox[] = [];
  let builtCount = -1;
  let stamp = 0;
  const key = (cx: number, cz: number) => (cx + 512) * 1024 + (cz + 512);

  function build() {
    grid.clear();
    for (const o of obstacles) {
      o._s = 0;
      const x0 = Math.floor(o.min.x / CELL);
      const x1 = Math.floor(o.max.x / CELL);
      const z0 = Math.floor(o.min.z / CELL);
      const z1 = Math.floor(o.max.z / CELL);
      for (let cx = x0; cx <= x1; cx++) {
        for (let cz = z0; cz <= z1; cz++) {
          const k = key(cx, cz);
          let a = grid.get(k);
          if (!a) grid.set(k, (a = []));
          a.push(o);
        }
      }
    }
    builtCount = obstacles.length;
  }

  function near(x0: number, z0: number, x1: number, z1: number): ObstacleBox[] {
    if (builtCount !== obstacles.length) build();
    stamp++;
    out.length = 0;
    const cx0 = Math.floor(x0 / CELL);
    const cx1 = Math.floor(x1 / CELL);
    const cz0 = Math.floor(z0 / CELL);
    const cz1 = Math.floor(z1 / CELL);
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cz = cz0; cz <= cz1; cz++) {
        const a = grid.get(key(cx, cz));
        if (!a) continue;
        for (const o of a) {
          if (o._s !== stamp) {
            o._s = stamp;
            out.push(o);
          }
        }
      }
    }
    return out;
  }

  function segmentTerrain(a: THREE.Vector3, dir: THREE.Vector3, len: number, step: number): number | null {
    if (a.y > 140 && a.y + dir.y * len > 140) return null;
    if (a.y <= hFn(a.x, a.z)) return 0;
    let prevT = 0;
    for (let t = step; ; t += step) {
      const tt = Math.min(t, len);
      const x = a.x + dir.x * tt;
      const y = a.y + dir.y * tt;
      const z = a.z + dir.z * tt;
      if (y <= hFn(x, z)) {
        let lo = prevT;
        let hi = tt;
        for (let i = 0; i < 9; i++) {
          const mid = (lo + hi) * 0.5;
          if (a.y + dir.y * mid <= hFn(a.x + dir.x * mid, a.z + dir.z * mid)) hi = mid;
          else lo = mid;
        }
        return hi;
      }
      prevT = tt;
      if (tt >= len) return null;
    }
  }

  function segmentHit(a: THREE.Vector3, b: THREE.Vector3, step = 1.2): WorldHit | null {
    _dir.subVectors(b, a);
    const len = _dir.length();
    if (len < 1e-7) return null;
    _dir.multiplyScalar(1 / len);
    let bestT = Infinity;
    let bestKind: 'ground' | 'obstacle' = 'ground';
    let bestObstacle: ObstacleBox | null = null;
    let hasBest = false;
    const cand = near(Math.min(a.x, b.x), Math.min(a.z, b.z), Math.max(a.x, b.x), Math.max(a.z, b.z));
    for (const o of cand) {
      const rt = rayBox(a, _dir, len, o, _tmpN);
      if (rt !== null && (!hasBest || rt < bestT)) {
        bestT = rt;
        _bestN.copy(_tmpN);
        bestKind = 'obstacle';
        bestObstacle = o;
        hasBest = true;
      }
    }
    const tt = segmentTerrain(a, _dir, hasBest ? bestT : len, step);
    if (tt !== null) {
      _p.copy(a).addScaledVector(_dir, tt);
      bestT = tt;
      nFn(_p.x, _p.z, _bestN);
      bestKind = 'ground';
      bestObstacle = null;
      hasBest = true;
    }
    if (!hasBest) return null;
    return {
      t: bestT,
      normal: _bestN.clone(),
      kind: bestKind,
      obstacle: bestObstacle,
      point: new THREE.Vector3().copy(a).addScaledVector(_dir, bestT),
    };
  }

  function raycast(origin: THREE.Vector3, dir: THREE.Vector3, maxDist = 2500): WorldHit | null {
    for (let t0 = 0; t0 < maxDist; t0 += 64) {
      _ra.copy(origin).addScaledVector(dir, t0);
      _rb.copy(origin).addScaledVector(dir, Math.min(t0 + 64, maxDist));
      const h = segmentHit(_ra, _rb, t0 < 300 ? 2 : 5);
      if (h) {
        h.dist = t0 + h.t;
        return h;
      }
    }
    return null;
  }

  return { segmentHit, raycast, nearby: (x: number, z: number, r: number) => near(x - r, z - r, x + r, z + r) };
}
