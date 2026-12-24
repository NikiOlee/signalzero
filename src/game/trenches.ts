import * as THREE from 'three';
import {
  fbm,
  hash2,
  makeCanvas,
  makeQueries,
  mulberry32,
  smooth,
  type GameWorld,
  type ObstacleBox,
} from './world';
import type { VisibilityController } from './visibility';

export const TRENCHES_MAP_ID = 'trenches';
const WORLD_SIZE = 720;
const WORLD_LIMIT = 330;

const SPAWN_A = { x: 0, z: -86 };
const SPAWN_B = { x: 0, z: 86 };

// Sharp angular castellated fire-bay zigzag (authentic WWI/WW2 firing bays & traverses)
function angularZigWave(t: number): number {
  const phase = ((t % 1) + 1) % 1;
  if (phase < 0.34) return 1;
  if (phase < 0.5) return 1 - ((phase - 0.34) / 0.16) * 2;
  if (phase < 0.84) return -1;
  return -1 + ((phase - 0.84) / 0.16) * 2;
}

function trenchZigOffset(x: number): number {
  return angularZigWave(x / 30) * 4.4;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Signed distance from any point (x, z) to the closest angular trench floor.
 * Uses crisp linear wall transitions for unmistakable military trench edges.
 */
function trenchInfo(x: number, z: number): { inTrench: number; parapet: number; floorDist: number } {
  let minD = Infinity;
  const az = Math.abs(z);
  const absX = Math.abs(x);

  // Frontline angular zigzag trenches at z ≈ ±74
  if (absX < 180) {
    const lineZ = 74 + trenchZigOffset(x);
    minD = Math.min(minD, Math.abs(az - lineZ));
  }
  // Support reserve angular trenches at z ≈ ±104
  if (absX < 170) {
    const supZ = 104 + trenchZigOffset(x + 15) * 0.85;
    minD = Math.min(minD, Math.abs(az - supZ));
  }
  // Communication trenches linking support to frontline (crisp stepped corridors)
  for (const cx of [-96, -48, 0, 48, 96]) {
    if (az >= 71 && az <= 108) {
      const stepOffset = az > 88 ? 2.2 : 0;
      minD = Math.min(minD, Math.abs(x - (cx + stepOffset)));
    }
  }
  // Forward listening saps poking crisply into No Man's Land
  for (const sx of [-68, -22, 24, 70]) {
    if (az >= 46 && az <= 76) {
      minD = Math.min(minD, Math.abs(x - sx));
    }
  }

  // Sharp flat-bottom trapezoid trench profile (steep walls + crisp lip)
  const inTrench = clamp01((2.58 - minD) / 0.72);
  // Crisp angular earthen parapet shoulder right outside the trench edge
  const parapetDist = Math.abs(minD - 3.35);
  const parapet = clamp01(1 - parapetDist / 1.15) * (1 - inTrench);
  return { inTrench, parapet, floorDist: minD };
}

export interface TrenchCoverSpot {
  x: number;
  z: number;
  faceYaw: number;
  inTrench: boolean;
}

/**
 * Finds the nearest tactical cover point inside an angular frontline/support trench
 * or forward listening sap, positioned along the fire-step facing the enemy side.
 */
export function nearestTrenchCover(x: number, z: number, team: 'A' | 'B'): TrenchCoverSpot {
  const side = team === 'A' ? -1 : 1;
  const enemyDirZ = team === 'A' ? 1 : -1;
  let bestX = Math.max(-124, Math.min(124, x));
  let bestZ = side * (74 + trenchZigOffset(bestX)) + enemyDirZ * 1.15;
  let bestDist = Infinity;

  // Candidate frontline fire-bay slots & forward saps
  const checkSlot = (cx: number, cz: number) => {
    const d = Math.hypot(cx - x, cz - z);
    if (d < bestDist) {
      bestDist = d;
      bestX = cx;
      bestZ = cz;
    }
  };

  for (let gx = -126; gx <= 126; gx += 6) {
    const fz = side * (74 + trenchZigOffset(gx)) + enemyDirZ * 1.05;
    checkSlot(gx, fz);
    const sz = side * (104 + trenchZigOffset(gx + 15) * 0.85) + enemyDirZ * 1.05;
    checkSlot(gx, sz);
  }
  for (const sx of [-68, -22, 24, 70]) {
    checkSlot(sx, side * 52);
    checkSlot(sx, side * 62);
  }

  return {
    x: bestX,
    z: bestZ,
    faceYaw: team === 'A' ? 0 : Math.PI,
    inTrench: trenchInfo(bestX, bestZ).inTrench > 0.45,
  };
}

// Deterministic shell craters scattered across No Man's Land
interface Crater {
  x: number;
  z: number;
  r: number;
  d: number;
}
const CRATERS: Crater[] = (() => {
  const rng = mulberry32(4049);
  const list: Crater[] = [];
  for (let i = 0; i < 42; i++) {
    const x = (rng() - 0.5) * 260;
    const z = (rng() - 0.5) * 116;
    if (Math.abs(z) > 64) continue;
    const r = 4.2 + rng() * 6.5;
    const d = 1.05 + rng() * 1.35;
    list.push({ x, z, r, d });
  }
  return list;
})();

export function trenchesHeightAt(x: number, z: number): number {
  let h = (fbm(x * 0.0085 + 3.7, z * 0.0085 + 9.2, 4) - 0.5) * 5.2;
  h += (fbm(x * 0.035 + 1.2, z * 0.035 + 4.4, 2) - 0.5) * 0.85;

  // Gently level the central No Man's Land battle strip so sightlines and running feel tight
  const battleMask = 1 - smooth(120, 210, Math.abs(z));
  h = h * (1 - battleMask * 0.52) + 1.15 * battleMask * 0.52;

  // Carve sharp angular WW2 trenches & crisp earthen parapets
  const ti = trenchInfo(x, z);
  h -= ti.inTrench * 2.32;
  h += ti.parapet * 0.92;

  // Carve muddy artillery craters in No Man's Land (slightly crisper lips, natural floor)
  for (let i = 0; i < CRATERS.length; i++) {
    const c = CRATERS[i];
    const dist = Math.hypot(x - c.x, z - c.z);
    if (dist > c.r * 1.45) continue;
    const bowl = 1 - smooth(c.r * 0.14, c.r * 0.94, dist);
    const lip = (1 - smooth(0, c.r * 0.36, Math.abs(dist - c.r * 0.98))) * (1 - bowl * 0.85);
    h -= bowl * c.d * (1 - ti.inTrench * 0.72);
    h += lip * c.d * 0.34;
  }

  // Rolling distant ridges sealing all 4 sides cleanly (zero horizon holes)
  const rimX = smooth(185, 360, Math.abs(x)) * 38;
  const rimZ = smooth(175, 360, Math.abs(z)) * 42;
  h += Math.max(rimX, rimZ);

  return h;
}

export function trenchesNormalAt(x: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
  const e = 1.2;
  out.set(
    trenchesHeightAt(x - e, z) - trenchesHeightAt(x + e, z),
    2 * e,
    trenchesHeightAt(x, z - e) - trenchesHeightAt(x, z + e),
  );
  return out.normalize();
}

function mudTexture(): THREE.CanvasTexture {
  const c = makeCanvas(256, 256);
  const g = c.getContext('2d')!;
  g.fillStyle = '#c8c2b6';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 6500; i++) {
    const v = 120 + Math.floor(Math.random() * 110);
    g.fillStyle = `rgba(${v},${Math.round(v * 0.96)},${Math.round(v * 0.88)},0.48)`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 4, 1 + Math.random() * 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function createTrenchesWorld(scene: THREE.Scene): GameWorld {
  const root = new THREE.Group();
  root.name = 'trenches_world_root';
  scene.add(root);

  const obstacles: ObstacleBox[] = [];
  const rand = mulberry32(1917);

  // Gloomy overcast European WW2 daylight with subtle warm horizon haze
  const sunDir = new THREE.Vector3(0.52, 0.42, -0.74).normalize();
  const sun = new THREE.DirectionalLight(0xdccdb8, 1.85);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -125;
  sc.right = 125;
  sc.top = 125;
  sc.bottom = -125;
  sc.near = 10;
  sc.far = 420;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.45;
  root.add(sun, sun.target);
  root.add(new THREE.HemisphereLight(0x88949e, 0x3b3328, 0.92));

  // Overcast atmospheric sky dome with distant orange-gray battlefield glow
  const skyUniforms = { sunDir: { value: sunDir } };
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 vP; uniform vec3 sunDir;
      void main(){
        vec3 d = normalize(vP);
        float h = max(d.y, 0.0);
        vec3 horizon = vec3(0.46, 0.47, 0.45);
        vec3 mid = vec3(0.28, 0.31, 0.34);
        vec3 top = vec3(0.16, 0.19, 0.22);
        vec3 col = mix(horizon, mid, smoothstep(0.0, 0.28, h));
        col = mix(col, top, smoothstep(0.22, 0.92, h));
        float glow = max(dot(d, normalize(sunDir)), 0.0);
        col += vec3(0.55, 0.32, 0.16) * pow(glow, 8.0) * 0.28;
        float horizFire = exp(-abs(d.y) * 9.0) * max(dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(-0.7, 0.0, 0.5))), 0.0);
        col += vec3(0.48, 0.22, 0.08) * horizFire * 0.45;
        col = mix(col, vec3(0.22, 0.20, 0.17), smoothstep(0.0, -0.18, d.y));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = new THREE.Group();
  sky.add(new THREE.Mesh(new THREE.SphereGeometry(2200, 28, 16), skyMat));
  root.add(sky);

  // Drifting artillery smoke / overcast cloud banks
  const clouds: THREE.Group[] = [];
  {
    const c = makeCanvas(128, 64);
    const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(64, 34, 4, 64, 34, 52);
    gr.addColorStop(0, 'rgba(130, 134, 138, 0.65)');
    gr.addColorStop(0.6, 'rgba(92, 94, 96, 0.28)');
    gr.addColorStop(1, 'rgba(70, 72, 74, 0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 64);
    const cTex = new THREE.CanvasTexture(c);
    cTex.colorSpace = THREE.SRGBColorSpace;
    const cMat = new THREE.SpriteMaterial({ map: cTex, transparent: true, depthWrite: false, fog: true, opacity: 0.72 });
    for (let i = 0; i < 18; i++) {
      const grp = new THREE.Group();
      for (let k = 0; k < 5; k++) {
        const sp = new THREE.Sprite(cMat);
        const sz = 110 + rand() * 140;
        sp.scale.set(sz * 1.6, sz * 0.7, 1);
        sp.position.set((k - 2) * 70 + rand() * 30, rand() * 18, rand() * 55);
        grp.add(sp);
      }
      grp.position.set((rand() - 0.5) * 1800, 165 + rand() * 95, (rand() - 0.5) * 1800);
      root.add(grp);
      clouds.push(grp);
    }
  }

  // Terrain mesh with high resolution for crisp angular WW2 trench walls
  const SEG = 240;
  const tGeo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, SEG, SEG);
  tGeo.rotateX(-Math.PI / 2);
  {
    const pos = tGeo.attributes.position;
    const col = new Float32Array(pos.count * 3);
    const mudDark = new THREE.Color(0x31281d);
    const wallClay = new THREE.Color(0x4b3d2b);
    const mudMid = new THREE.Color(0x524532);
    const churned = new THREE.Color(0x463b2a);
    const deadGrass = new THREE.Color(0x53563c);
    const ridgeRock = new THREE.Color(0x4e4a43);
    const c = new THREE.Color();
    const n = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = trenchesHeightAt(x, z);
      pos.setY(i, h);
      trenchesNormalAt(x, z, n);
      const ti = trenchInfo(x, z);
      const slope = 1 - n.y;
      const noiseMix = fbm(x * 0.04 + 12, z * 0.04 + 3, 3);
      c.copy(mudMid).lerp(deadGrass, smooth(115, 220, Math.abs(z)) * 0.72 + noiseMix * 0.25);
      c.lerp(churned, smooth(0.45, 0.85, noiseMix) * (1 - smooth(100, 160, Math.abs(z))));
      // Darken trench floors sharply & emphasize crisp raw clay parapet lips
      c.lerp(mudDark, ti.inTrench * 0.88);
      c.lerp(wallClay, ti.parapet * 0.65);
      c.lerp(ridgeRock, Math.max(smooth(0.18, 0.42, slope), smooth(18, 40, h)));
      const jitter = 0.9 + hash2(i, 41) * 0.2;
      col[i * 3] = c.r * jitter;
      col[i * 3 + 1] = c.g * jitter;
      col[i * 3 + 2] = c.b * jitter;
    }
    tGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const uv = tGeo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 95, uv.getY(i) * 95);
    tGeo.computeVertexNormals();
  }
  const mudTex = mudTexture();
  const terrain = new THREE.Mesh(
    tGeo,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: mudTex,
      bumpMap: mudTex,
      bumpScale: 1.6,
      flatShading: true,
      roughness: 0.96,
      metalness: 0.02,
    }),
  );
  terrain.receiveShadow = true;
  root.add(terrain);

  // Seamless outer horizon skirt so no edge/void is ever visible from any angle
  {
    const outerGeo = new THREE.RingGeometry(WORLD_SIZE * 0.46, 1650, 48, 4);
    outerGeo.rotateX(-Math.PI / 2);
    const op = outerGeo.attributes.position;
    for (let i = 0; i < op.count; i++) {
      const ox = op.getX(i);
      const oz = op.getZ(i);
      const r = Math.hypot(ox, oz);
      const skirtY = 34 + smooth(380, 1450, r) * 28 + (fbm(ox * 0.004, oz * 0.004, 2) - 0.5) * 14;
      op.setY(i, skirtY);
    }
    outerGeo.computeVertexNormals();
    const outerMat = new THREE.MeshStandardMaterial({ color: 0x47453e, roughness: 1, metalness: 0 });
    const skirt = new THREE.Mesh(outerGeo, outerMat);
    skirt.matrixAutoUpdate = false;
    skirt.updateMatrix();
    root.add(skirt);
  }

  // Muddy water puddles sitting inside deepest craters
  const puddleMat = new THREE.MeshStandardMaterial({
    color: 0x3b3f3a,
    roughness: 0.16,
    metalness: 0.55,
    transparent: true,
    opacity: 0.86,
  });
  for (let i = 0; i < CRATERS.length; i++) {
    const c = CRATERS[i];
    if (c.d < 1.35) continue;
    const g = new THREE.CircleGeometry(c.r * 0.52, 12);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, puddleMat);
    m.position.set(c.x, trenchesHeightAt(c.x, c.z) + 0.18, c.z);
    m.receiveShadow = true;
    root.add(m);
  }

  // Shared materials for authentic WW2 trench props
  const timberMat = new THREE.MeshStandardMaterial({ color: 0x4c3a28, roughness: 0.94, metalness: 0.02 });
  const plankMat = new THREE.MeshStandardMaterial({ color: 0x5c4731, roughness: 0.92, metalness: 0.02 });
  const sandbagMat = new THREE.MeshStandardMaterial({ color: 0x8b7e5f, roughness: 0.96, metalness: 0.01 });
  const wireMat = new THREE.MeshStandardMaterial({ color: 0x353533, roughness: 0.48, metalness: 0.72 });
  const crateMat = new THREE.MeshStandardMaterial({ color: 0x53573f, roughness: 0.88, metalness: 0.05 });
  const stumpMat = new THREE.MeshStandardMaterial({ color: 0x362d24, roughness: 0.98, metalness: 0.0 });

  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3();

  // Instanced trench timber duckboards, angular revetment wall panels, fire-steps, posts & sandbag parapets
  const revetMat = new THREE.MeshStandardMaterial({ color: 0x3e3226, roughness: 0.9, metalness: 0.08, flatShading: true });
  const duckTransforms: THREE.Matrix4[] = [];
  const bagTransforms: THREE.Matrix4[] = [];
  const postTransforms: THREE.Matrix4[] = [];
  const panelTransforms: THREE.Matrix4[] = [];
  const fireStepTransforms: THREE.Matrix4[] = [];
  const crateTransforms: THREE.Matrix4[] = [];

  for (const side of [-1, 1]) {
    for (const lineBase of [74, 104]) {
      const xOff = lineBase === 104 ? 15 : 0;
      const amp = lineBase === 104 ? 0.85 : 1;
      let x = -132;
      while (x <= 132) {
        const z = side * (lineBase + trenchZigOffset(x + xOff) * amp);
        const zPrev = side * (lineBase + trenchZigOffset(x - 0.8 + xOff) * amp);
        const zNext = side * (lineBase + trenchZigOffset(x + 0.8 + xOff) * amp);
        const dzDx = (zNext - zPrev) / 1.6;
        const segYaw = -Math.atan2(dzDx, 1);
        const nx = Math.sin(segYaw);
        const nz = Math.cos(segYaw);
        const floorY = trenchesHeightAt(x, z);

        // Crisp slatted duckboard walkway centered on angular trench floor
        _e.set(0, segYaw, 0);
        _q.setFromEuler(_e);
        _p.set(x, floorY + 0.06, z);
        _s.set(1, 1, 1);
        _m.compose(_p, _q, _s);
        duckTransforms.push(_m.clone());

        // Crisp wooden fire-step ledge on the enemy-facing inner wall
        const facingDir = -side;
        const fsX = x + nx * (facingDir * 1.42);
        const fsZ = z + nz * (facingDir * 1.42);
        _e.set(0, segYaw, 0);
        _q.setFromEuler(_e);
        _p.set(fsX, floorY + 0.42, fsZ);
        _s.set(1, 1, 1);
        _m.compose(_p, _q, _s);
        fireStepTransforms.push(_m.clone());

        // Sharp angular vertical revetment walls & heavy timber bracing posts on BOTH inner walls
        for (const ws of [-2.08, 2.08]) {
          const px = x + nx * ws;
          const pz = z + nz * ws;
          _e.set(0, segYaw, 0);
          _q.setFromEuler(_e);
          // Continuous board/iron wall panel creating razor-sharp trench edges
          _p.set(px, floorY + 1.15, pz);
          _s.set(1, 1, 1);
          _m.compose(_p, _q, _s);
          panelTransforms.push(_m.clone());

          // Vertical timber brace post protruding sharply above the lip
          _e.set((rand() - 0.5) * 0.03, segYaw, (rand() - 0.5) * 0.03);
          _q.setFromEuler(_e);
          _p.set(px - Math.cos(segYaw) * 1.42, floorY + 1.24, pz + Math.sin(segYaw) * 1.42);
          _s.set(1, 1, 1);
          _m.compose(_p, _q, _s);
          postTransforms.push(_m.clone());
        }

        // Sharp stacked sandbag parapet right on top of the enemy-facing edge
        const bx = x + nx * (facingDir * 2.52);
        const bz = z + nz * (facingDir * 2.52);
        const rimY = floorY + 2.15;
        const layers = lineBase === 74 ? 3 : 2;
        for (let ly = 0; ly < layers; ly++) {
          for (let off = -1; off <= 1; off++) {
            if (ly === 2 && Math.abs(off) === 1 && rand() < 0.25) continue;
            const sx = bx + Math.cos(segYaw) * (off * 0.96 + (ly % 2) * 0.24);
            const sz = bz - Math.sin(segYaw) * (off * 0.96 + (ly % 2) * 0.24);
            _e.set(0, segYaw + (rand() - 0.5) * 0.06, 0);
            _q.setFromEuler(_e);
            _p.set(sx, rimY + 0.16 + ly * 0.32, sz);
            _s.set(1.0, 0.96, 0.96);
            _m.compose(_p, _q, _s);
            bagTransforms.push(_m.clone());
          }
        }

        // Occasional ammo crates tucked squarely along rear wall
        if (rand() < 0.08) {
          const cx = x - nx * (facingDir * 1.35);
          const cz = z - nz * (facingDir * 1.35);
          _e.set(0, segYaw + (rand() - 0.5) * 0.12, 0);
          _q.setFromEuler(_e);
          _p.set(cx, floorY + 0.32, cz);
          _s.set(1, 1, 1);
          _m.compose(_p, _q, _s);
          crateTransforms.push(_m.clone());
        }

        // Advance constant arc-length (~2.9m) so diagonal traverse legs never have gaps
        x += 2.9 / Math.hypot(1, dzDx);
      }
    }

    // Crisp angular walls for forward listening saps poking into No Man's Land
    for (const sx of [-68, -22, 24, 70]) {
      for (let az = 48; az <= 72; az += 3.0) {
        const z = side * az;
        const fy = trenchesHeightAt(sx, z);
        _e.set(0, Math.PI / 2, 0);
        _q.setFromEuler(_e);
        _p.set(sx, fy + 0.06, z);
        _s.set(1, 1, 1);
        _m.compose(_p, _q, _s);
        duckTransforms.push(_m.clone());
        for (const wx of [-1.95, 1.95]) {
          _p.set(sx + wx, fy + 1.05, z);
          _m.compose(_p, _q, _s);
          panelTransforms.push(_m.clone());
        }
      }
    }
  }

  const addInst = (geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[], castShadow = false) => {
    if (list.length === 0) return;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    for (let i = 0; i < list.length; i++) im.setMatrixAt(i, list[i]);
    im.count = list.length;
    im.castShadow = castShadow;
    im.receiveShadow = true;
    im.computeBoundingSphere();
    root.add(im);
  };

  addInst(new THREE.BoxGeometry(3.05, 0.12, 1.92), plankMat, duckTransforms, false);
  addInst(new THREE.BoxGeometry(3.05, 0.72, 0.82), plankMat, fireStepTransforms, true);
  addInst(new THREE.BoxGeometry(3.25, 2.38, 0.24), revetMat, panelTransforms, true);
  addInst(new THREE.BoxGeometry(0.2, 2.65, 0.2), timberMat, postTransforms, false);
  addInst(new THREE.BoxGeometry(0.98, 0.34, 0.56), sandbagMat, bagTransforms, true);
  addInst(new THREE.BoxGeometry(0.95, 0.56, 0.56), crateMat, crateTransforms, true);

  // Dugout timber shelter bunkers behind frontline trenches (physical cover!)
  for (const side of [-1, 1]) {
    for (const bx of [-58, -18, 26, 66]) {
      const bz = side * (86 + (rand() - 0.5) * 3);
      const by = trenchesHeightAt(bx, bz);
      const dugout = new THREE.Group();
      const roof = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.9, 5.2), timberMat);
      roof.position.set(0, 2.5, 0);
      roof.castShadow = true;
      roof.receiveShadow = true;
      dugout.add(roof);
      const back = new THREE.Mesh(new THREE.BoxGeometry(8.5, 2.6, 1.1), timberMat);
      back.position.set(0, 1.1, side * 2.0);
      dugout.add(back);
      for (const px of [-3.6, 3.6]) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.6, 5.2), timberMat);
        wall.position.set(px, 1.1, 0);
        dugout.add(wall);
      }
      // Sandbag cap over bunker roof
      const cap = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.72, 5.5), sandbagMat);
      cap.position.set(0, 3.15, 0);
      cap.castShadow = true;
      cap.receiveShadow = true;
      dugout.add(cap);
      dugout.position.set(bx, by - 0.25, bz);
      root.add(dugout);
      obstacles.push({
        min: new THREE.Vector3(bx - 4.3, by - 1, bz - 2.6),
        max: new THREE.Vector3(bx + 4.3, by + 3.6, bz + 2.6),
        kind: 'structure',
      });
    }
  }

  // Coiled barbed wire entanglements with X-pickets across No Man's Land
  const coilGeo = new THREE.TorusGeometry(0.68, 0.032, 6, 14);
  const picketGeo = new THREE.BoxGeometry(0.09, 1.65, 0.09);
  const coilList: THREE.Matrix4[] = [];
  const picketList: THREE.Matrix4[] = [];
  for (const bandZ of [-52, -26, 26, 52]) {
    for (let x = -112; x <= 112; x += 7.5) {
      if (Math.abs(x) < 10 && Math.abs(bandZ) < 35) continue; // Keep narrow central assault corridor open
      const z = bandZ + (rand() - 0.5) * 4.5;
      const y = trenchesHeightAt(x, z);
      for (const sAng of [-0.55, 0.55]) {
        _e.set(sAng, rand() * 0.25, 0.35 * (sAng > 0 ? 1 : -1));
        _q.setFromEuler(_e);
        _p.set(x, y + 0.62, z);
        _s.set(1, 1, 1);
        _m.compose(_p, _q, _s);
        picketList.push(_m.clone());
      }
      for (let k = -2; k <= 2; k++) {
        _e.set(0.15, rand() * 0.4, (rand() - 0.5) * 0.3);
        _q.setFromEuler(_e);
        _p.set(x + k * 0.95, y + 0.66, z + (rand() - 0.5) * 0.45);
        _s.set(0.95 + rand() * 0.16, 0.95 + rand() * 0.16, 1);
        _m.compose(_p, _q, _s);
        coilList.push(_m.clone());
      }
    }
  }
  addInst(picketGeo, timberMat, picketList, false);
  addInst(coilGeo, wireMat, coilList, false);

  // Blasted artillery tree stumps around No Man's Land & rear ridges
  const stumpGeo = new THREE.CylinderGeometry(0.24, 0.52, 4.4, 7);
  const stumpList: THREE.Matrix4[] = [];
  for (let i = 0; i < 62; i++) {
    const x = (rand() - 0.5) * 340;
    const z = (rand() - 0.5) * 280;
    if (Math.abs(z) > 64 && Math.abs(z) < 112 && Math.abs(x) < 140) continue; // Keep trenches clear
    const y = trenchesHeightAt(x, z);
    const scY = 0.65 + rand() * 1.45;
    _e.set((rand() - 0.5) * 0.18, rand() * Math.PI * 2, (rand() - 0.5) * 0.18);
    _q.setFromEuler(_e);
    _p.set(x, y + 1.8 * scY, z);
    _s.set(0.85 + rand() * 0.65, scY, 0.85 + rand() * 0.65);
    _m.compose(_p, _q, _s);
    stumpList.push(_m.clone());
  }
  addInst(stumpGeo, stumpMat, stumpList, true);

  // Distant ruined wall silhouettes near flanks for atmospheric WW2 horizon
  const ruinMat = new THREE.MeshStandardMaterial({ color: 0x57524a, roughness: 0.97, flatShading: true });
  for (const [rx, rz, rw, rh] of [
    [-125, -22, 16, 11],
    [132, 18, 18, 13],
    [-148, 42, 12, 8],
    [146, -38, 14, 9],
  ] as const) {
    const ry = trenchesHeightAt(rx, rz);
    const wall = new THREE.Mesh(new THREE.BoxGeometry(rw, rh, 2.2), ruinMat);
    wall.position.set(rx, ry + rh * 0.45, rz);
    wall.rotation.y = (rand() - 0.5) * 0.7;
    wall.castShadow = true;
    wall.receiveShadow = true;
    root.add(wall);
  }

  terrain.matrixAutoUpdate = false;
  terrain.updateMatrix();

  const q = makeQueries(obstacles, trenchesHeightAt, trenchesNormalAt);

  function update(camPos: THREE.Vector3, focus: THREE.Vector3, dt = 0.016, vis?: VisibilityController) {
    sky.position.copy(camPos);
    for (const c of clouds) {
      c.position.x += 4.2 * dt;
      if (c.position.x > 1000) c.position.x = -1000;
      c.visible = vis ? vis.isSphereVisible(c.position.x, c.position.y, c.position.z, 260) : true;
    }
    sun.target.position.copy(focus);
    sun.position.copy(focus).addScaledVector(sunDir, 180);
    sun.target.updateMatrixWorld();
  }

  function createEnvironment(renderer: THREE.WebGLRenderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x6b7075);
    const key = new THREE.DirectionalLight(0xdccdb8, 1.4);
    key.position.set(20, 18, -24);
    envScene.add(key);
    envScene.add(new THREE.HemisphereLight(0x88949e, 0x3b3328, 0.9));
    scene.environment = pmrem.fromScene(envScene, 0.04).texture;
    pmrem.dispose();
  }

  function dispose() {
    scene.remove(root);
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      if (m.material) {
        for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
          const sm = mat as THREE.MeshStandardMaterial;
          if (sm.map) sm.map.dispose();
          mat.dispose();
        }
      }
    });
    if (sun.shadow.map) sun.shadow.map.dispose();
  }

  return {
    id: TRENCHES_MAP_ID,
    name: 'Окопы',
    setGrass: () => undefined,
    size: WORLD_SIZE,
    limit: WORLD_LIMIT,
    heightAt: trenchesHeightAt,
    normalAt: trenchesNormalAt,
    obstacles,
    segmentHit: q.segmentHit,
    raycast: q.raycast,
    nearby: q.nearby,
    update,
    sun,
    terrain,
    createEnvironment,
    dispose,
    fogColor: 0x6f7370,
    fogNear: 120,
    fogFar: 680,
    background: 0x6b706d,
    exposure: 1.0,
    grade: { sat: 0.88, tint: [1.0, 0.98, 0.93] },
    spawnPlayer: { x: SPAWN_A.x, z: SPAWN_A.z, heading: 0 },
    spawnA: (i: number) => ({ x: ((i % 6) - 2.5) * 14, z: SPAWN_A.z, heading: 0 }),
    spawnB: (i: number) => ({ x: ((i % 6) - 2.5) * 14, z: SPAWN_B.z, heading: Math.PI }),
    objectives: [{ x: 0, z: 0 }],
    objJitter: 12,
  };
}
