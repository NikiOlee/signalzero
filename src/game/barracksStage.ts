import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  buildSoldierMesh,
  createSoldierPalette,
  createSoldierSharedGeos,
  getBarracksUnit,
  type SoldierMaterialPalette,
  type SoldierRig,
} from './infantry';

export interface BarracksShowcase {
  scene: THREE.Scene;
  soldierCount: number;
  setUnit: (unitId: string) => void;
  update: (dt: number, elapsedSec: number) => void;
  dispose: () => void;
}

const ROOM_W = 22.0;
const ROOM_L = 16.0;
const ROOM_H = 5.4;

function makeWoodFloorTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#4e3c29';
  ctx.fillRect(0, 0, 512, 512);
  const plankH = 32;
  for (let row = 0; row < 512 / plankH; row++) {
    const shade = 64 + ((row * 37) % 24);
    ctx.fillStyle = `rgb(${shade + 18}, ${shade}, ${Math.max(18, shade - 18)})`;
    ctx.fillRect(0, row * plankH, 512, plankH - 2);
    // Grain streaks
    ctx.fillStyle = 'rgba(20, 14, 8, 0.2)';
    for (let g = 0; g < 6; g++) {
      const gy = row * plankH + 3 + ((g * 7 + row * 3) % (plankH - 6));
      ctx.fillRect(0, gy, 512, 1.5);
    }
    // Butt joints
    const jx = (row * 173 + 91) % 512;
    ctx.fillStyle = 'rgba(18, 12, 8, 0.72)';
    ctx.fillRect(jx, row * plankH, 3, plankH);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.5, 2.5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePlasterWallTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  // Upper muted military olive-grey plaster
  ctx.fillStyle = '#5a5f54';
  ctx.fillRect(0, 0, 512, 340);
  // Lower dark wood wainscoting
  ctx.fillStyle = '#3f3528';
  ctx.fillRect(0, 340, 512, 172);
  ctx.fillStyle = '#2a2219';
  ctx.fillRect(0, 336, 512, 8);
  // Subtle plaster wear
  for (let i = 0; i < 4500; i++) {
    const x = (Math.imul(i * 48271, 2246822519) >>> 0) % 512;
    const y = (Math.imul(i * 69621, 3266489917) >>> 0) % 340;
    const a = (i % 7) * 0.015;
    ctx.fillStyle = i % 2 === 0 ? `rgba(28,30,24,${a})` : `rgba(180,185,168,${a * 0.7})`;
    ctx.fillRect(x, y, 2, 2);
  }
  // Vertical panel seams on wainscoting
  ctx.fillStyle = 'rgba(20, 15, 10, 0.45)';
  for (let x = 0; x < 512; x += 32) {
    ctx.fillRect(x, 340, 2, 172);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(2.5, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeWallMapTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 320;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#c8be9b';
  ctx.fillRect(0, 0, 512, 320);
  ctx.strokeStyle = '#3a3222';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 504, 312);
  // Grid lines
  ctx.strokeStyle = 'rgba(72, 62, 42, 0.25)';
  ctx.lineWidth = 1;
  for (let x = 40; x < 512; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 320);
    ctx.stroke();
  }
  for (let y = 40; y < 320; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }
  // Coastline / tactical contour blobs
  ctx.fillStyle = 'rgba(130, 146, 104, 0.55)';
  ctx.beginPath();
  ctx.ellipse(170, 160, 110, 82, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(340, 150, 105, 90, 0.3, 0, Math.PI * 2);
  ctx.fill();
  // Tactical arrows
  ctx.strokeStyle = '#991b1b';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(140, 190);
  ctx.quadraticCurveTo(235, 130, 320, 145);
  ctx.stroke();
  ctx.strokeStyle = '#1d4ed8';
  ctx.beginPath();
  ctx.moveTo(390, 110);
  ctx.quadraticCurveTo(310, 175, 250, 185);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface SoldierSlot {
  x: number;
  z: number;
  yaw: number;
  pose: 'stand' | 'sit';
  seatY?: number;
  withRifle?: boolean;
  phase: number;
}

/**
 * Exactly 30 atmospheric seated & standing soldier positions inside the barracks.
 */
const BARRACKS_SLOTS: readonly SoldierSlot[] = [
  // Sitting along left-side lower bunks (6)
  { x: -7.1, z: -4.2, yaw: 1.55, pose: 'sit', seatY: 0.52, withRifle: true, phase: 0.2 },
  { x: -7.1, z: -2.4, yaw: 1.48, pose: 'sit', seatY: 0.52, withRifle: true, phase: 1.1 },
  { x: -7.1, z: -0.6, yaw: 1.62, pose: 'sit', seatY: 0.52, withRifle: false, phase: 2.0 },
  { x: -7.1, z: 1.2, yaw: 1.5, pose: 'sit', seatY: 0.52, withRifle: true, phase: 2.9 },
  { x: -7.1, z: 3.0, yaw: 1.6, pose: 'sit', seatY: 0.52, withRifle: true, phase: 3.7 },
  { x: -7.1, z: 4.8, yaw: 1.42, pose: 'sit', seatY: 0.52, withRifle: false, phase: 4.6 },

  // Sitting along right-side lower bunks (6)
  { x: 7.1, z: -4.2, yaw: -1.55, pose: 'sit', seatY: 0.52, withRifle: true, phase: 0.7 },
  { x: 7.1, z: -2.4, yaw: -1.48, pose: 'sit', seatY: 0.52, withRifle: false, phase: 1.5 },
  { x: 7.1, z: -0.6, yaw: -1.62, pose: 'sit', seatY: 0.52, withRifle: true, phase: 2.4 },
  { x: 7.1, z: 1.2, yaw: -1.52, pose: 'sit', seatY: 0.52, withRifle: true, phase: 3.2 },
  { x: 7.1, z: 3.0, yaw: -1.58, pose: 'sit', seatY: 0.52, withRifle: false, phase: 4.1 },
  { x: 7.1, z: 4.8, yaw: -1.44, pose: 'sit', seatY: 0.52, withRifle: true, phase: 5.0 },

  // Sitting on central mess table benches (6)
  { x: -1.9, z: -1.55, yaw: 0.05, pose: 'sit', seatY: 0.48, withRifle: false, phase: 0.4 },
  { x: 0.0, z: -1.55, yaw: 0.0, pose: 'sit', seatY: 0.48, withRifle: false, phase: 1.3 },
  { x: 1.9, z: -1.55, yaw: -0.08, pose: 'sit', seatY: 0.48, withRifle: false, phase: 2.2 },
  { x: -1.9, z: 0.65, yaw: Math.PI - 0.05, pose: 'sit', seatY: 0.48, withRifle: false, phase: 3.1 },
  { x: 0.0, z: 0.65, yaw: Math.PI, pose: 'sit', seatY: 0.48, withRifle: false, phase: 4.0 },
  { x: 1.9, z: 0.65, yaw: Math.PI + 0.08, pose: 'sit', seatY: 0.48, withRifle: false, phase: 4.9 },

  // Standing in rear formation / inspecting wall map (6)
  { x: -4.2, z: -5.4, yaw: 0.35, pose: 'stand', withRifle: true, phase: 0.5 },
  { x: -2.4, z: -5.6, yaw: 0.15, pose: 'stand', withRifle: true, phase: 1.8 },
  { x: -0.8, z: -5.7, yaw: 0.04, pose: 'stand', withRifle: true, phase: 2.7 },
  { x: 0.9, z: -5.65, yaw: -0.1, pose: 'stand', withRifle: true, phase: 3.6 },
  { x: 2.6, z: -5.5, yaw: -0.22, pose: 'stand', withRifle: true, phase: 4.4 },
  { x: 4.3, z: -5.25, yaw: -0.4, pose: 'stand', withRifle: true, phase: 5.3 },

  // Standing foreground & side groups talking / ready (6)
  { x: -4.5, z: 2.6, yaw: 0.65, pose: 'stand', withRifle: true, phase: 0.9 },
  { x: -3.1, z: 3.4, yaw: 0.25, pose: 'stand', withRifle: true, phase: 2.1 },
  { x: -1.4, z: 3.6, yaw: -0.12, pose: 'stand', withRifle: true, phase: 3.3 },
  { x: 1.5, z: 3.5, yaw: 0.18, pose: 'stand', withRifle: true, phase: 4.2 },
  { x: 3.4, z: 3.2, yaw: -0.35, pose: 'stand', withRifle: true, phase: 5.1 },
  { x: 4.7, z: 2.3, yaw: -0.78, pose: 'stand', withRifle: true, phase: 5.8 },
];

export function createBarracksShowcase(renderer: THREE.WebGLRenderer, isSoftwareGl: boolean): BarracksShowcase {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1f221d);
  scene.fog = new THREE.Fog(0x1f221d, 18, 36);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmrem.dispose();

  const disposables: Array<{ dispose: () => void }> = [envTex];
  const mats: THREE.Material[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };

  // Lighting: cool daylight window hemisphere + warm overhead hanging bulb key lights
  const hemi = new THREE.HemisphereLight(0x9fb8d4, 0x3b2f21, 0.85);
  scene.add(hemi);

  const lampPositions: Array<[number, number, number]> = [
    [-4.2, 4.45, -2.5],
    [4.2, 4.45, -2.5],
    [0, 4.45, 2.2],
  ];
  const warmMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffe4a8 }));
  const shadeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2a3328, roughness: 0.48, metalness: 0.6 }));
  const cordMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.9 }));

  for (let i = 0; i < lampPositions.length; i++) {
    const [lx, ly, lz] = lampPositions[i];
    const light = new THREE.PointLight(0xffcb82, 26, 20, 1.45);
    light.position.set(lx, ly - 0.15, lz);
    scene.add(light);

    const cord = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.02, 0.02, ROOM_H - ly, 6)), cordMat);
    cord.position.set(lx, ly + (ROOM_H - ly) * 0.5, lz);
    scene.add(cord);

    const shade = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.36, 0.2, 14, 1, true)), shadeMat);
    shade.position.set(lx, ly + 0.08, lz);
    scene.add(shade);

    const bulb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.09, 10, 8)), warmMat);
    bulb.position.set(lx, ly - 0.02, lz);
    scene.add(bulb);
  }

  // Subtle angled key light mimicking window daylight
  const key = new THREE.DirectionalLight(0xc8dcf2, 0.95);
  key.position.set(-10, 7, 8);
  key.castShadow = !isSoftwareGl;
  if (key.castShadow) {
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.03;
    key.shadow.camera.left = -12;
    key.shadow.camera.right = 12;
    key.shadow.camera.top = 10;
    key.shadow.camera.bottom = -10;
    key.shadow.camera.near = 2;
    key.shadow.camera.far = 32;
  }
  scene.add(key);

  // Textures
  const floorTex = makeWoodFloorTexture();
  const wallTex = makePlasterWallTexture();
  const mapTex = makeWallMapTexture();
  disposables.push(floorTex, wallTex, mapTex);

  // Floor & ceiling
  const floor = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(ROOM_W, ROOM_L)),
    trackMat(new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.86, metalness: 0.04 })),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const ceiling = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(ROOM_W, ROOM_L)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x2c2b24, roughness: 0.95 })),
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = ROOM_H;
  scene.add(ceiling);

  // Walls
  const wallMat = trackMat(new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.92, metalness: 0.02 }));
  const backWall = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(ROOM_W, ROOM_H)), wallMat);
  backWall.position.set(0, ROOM_H / 2, -ROOM_L / 2);
  backWall.receiveShadow = true;
  scene.add(backWall);

  const frontWall = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(ROOM_W, ROOM_H)), wallMat);
  frontWall.rotation.y = Math.PI;
  frontWall.position.set(0, ROOM_H / 2, ROOM_L / 2);
  scene.add(frontWall);

  const leftWall = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(ROOM_L, ROOM_H)), wallMat);
  leftWall.rotation.y = Math.PI / 2;
  leftWall.position.set(-ROOM_W / 2, ROOM_H / 2, 0);
  leftWall.receiveShadow = true;
  scene.add(leftWall);

  const rightWall = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(ROOM_L, ROOM_H)), wallMat);
  rightWall.rotation.y = -Math.PI / 2;
  rightWall.position.set(ROOM_W / 2, ROOM_H / 2, 0);
  rightWall.receiveShadow = true;
  scene.add(rightWall);

  // Ceiling wooden rafters
  const beamMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x382a1e, roughness: 0.9 }));
  const beamGeo = trackGeo(new THREE.BoxGeometry(ROOM_W, 0.28, 0.28));
  for (let z = -6; z <= 6; z += 3) {
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(0, ROOM_H - 0.14, z);
    scene.add(beam);
  }

  // Barracks windows on back wall
  const windowGlassMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x9ab7d1 }));
  const frameMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x26211b, roughness: 0.8 }));
  for (const wx of [-6.2, 6.2]) {
    const pane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.8, 1.85)), windowGlassMat);
    pane.position.set(wx, 3.25, -ROOM_L / 2 + 0.04);
    scene.add(pane);
    const barH = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.9, 0.08, 0.09)), frameMat);
    barH.position.set(wx, 3.25, -ROOM_L / 2 + 0.06);
    scene.add(barH);
    const barV = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 1.95, 0.09)), frameMat);
    barV.position.set(wx, 3.25, -ROOM_L / 2 + 0.06);
    scene.add(barV);
  }

  // Tactical map board centered on back wall
  const mapBoard = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(4.2, 2.55)),
    trackMat(new THREE.MeshStandardMaterial({ map: mapTex, roughness: 0.85 })),
  );
  mapBoard.position.set(0, 3.1, -ROOM_L / 2 + 0.06);
  scene.add(mapBoard);

  // Iron-framed bunk beds along left & right walls
  const ironMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2a2f33, roughness: 0.52, metalness: 0.68 }));
  const mattressMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5d614a, roughness: 0.94 }));
  const pillowMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc2b99f, roughness: 0.9 }));
  const crateMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4c3a25, roughness: 0.86 }));

  const bunkPostGeo = trackGeo(new THREE.BoxGeometry(0.08, 2.15, 0.08));
  const mattressGeo = trackGeo(new THREE.BoxGeometry(2.2, 0.18, 1.05));
  const pillowGeo = trackGeo(new THREE.BoxGeometry(0.45, 0.14, 0.68));
  const lockerGeo = trackGeo(new THREE.BoxGeometry(0.85, 0.42, 0.52));

  for (const side of [-1, 1]) {
    for (const bz of [-4.2, -1.6, 1.2, 3.8]) {
      const bx = side * 8.4;
      for (const px of [-1.06, 1.06]) {
        for (const pz of [-0.5, 0.5]) {
          const post = new THREE.Mesh(bunkPostGeo, ironMat);
          post.position.set(bx + px, 1.075, bz + pz);
          post.castShadow = !isSoftwareGl;
          scene.add(post);
        }
      }
      for (const by of [0.46, 1.56]) {
        const mat = new THREE.Mesh(mattressGeo, mattressMat);
        mat.position.set(bx, by, bz);
        mat.receiveShadow = true;
        scene.add(mat);
        const pil = new THREE.Mesh(pillowGeo, pillowMat);
        pil.position.set(bx + side * 0.72, by + 0.14, bz);
        scene.add(pil);
      }
      // Footlocker at end of each bunk
      const locker = new THREE.Mesh(lockerGeo, crateMat);
      locker.position.set(side * 6.5, 0.21, bz + 0.72);
      locker.castShadow = !isSoftwareGl;
      scene.add(locker);
    }
  }

  // Central mess table & benches
  const tableTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.4, 0.1, 1.25)), crateMat);
  tableTop.position.set(0, 0.78, -0.45);
  tableTop.castShadow = !isSoftwareGl;
  tableTop.receiveShadow = true;
  scene.add(tableTop);
  const legGeo = trackGeo(new THREE.BoxGeometry(0.12, 0.78, 0.12));
  for (const lx of [-2.8, 2.8]) {
    for (const lz of [-0.95, 0.05]) {
      const leg = new THREE.Mesh(legGeo, ironMat);
      leg.position.set(lx, 0.39, lz);
      scene.add(leg);
    }
  }
  const benchGeo = trackGeo(new THREE.BoxGeometry(6.2, 0.08, 0.42));
  for (const bz of [-1.55, 0.65]) {
    const bench = new THREE.Mesh(benchGeo, crateMat);
    bench.position.set(0, 0.46, bz);
    bench.receiveShadow = true;
    scene.add(bench);
  }

  // Cast-iron stove in rear-left corner
  const stoveMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1c1e20, roughness: 0.58, metalness: 0.72 }));
  const stove = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.46, 0.5, 1.1, 14)), stoveMat);
  stove.position.set(-9.4, 0.55, -6.3);
  scene.add(stove);
  const pipe = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.12, 0.12, 4.4, 10)), stoveMat);
  pipe.position.set(-9.4, 3.2, -6.3);
  scene.add(pipe);
  const ember = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.16, 10)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0xff6b22 })),
  );
  ember.position.set(-9.08, 0.45, -5.98);
  ember.rotation.y = Math.PI / 4;
  scene.add(ember);

  // Soldier management (30 soldiers always dressed in selected Barracks unit)
  const sharedGeos = createSoldierSharedGeos();
  const soldierGroup = new THREE.Group();
  soldierGroup.name = 'barracks_soldiers';
  scene.add(soldierGroup);

  let activePalette: SoldierMaterialPalette | null = null;
  let activeUnitId = '';
  const soldiers: Array<{ rig: SoldierRig; slot: SoldierSlot }> = [];

  function setUnit(unitId: string): void {
    const unit = getBarracksUnit(unitId);
    if (unit.id === activeUnitId && soldiers.length === BARRACKS_SLOTS.length) return;
    activeUnitId = unit.id;
    soldierGroup.clear();
    soldiers.length = 0;
    activePalette?.dispose();
    activePalette = createSoldierPalette(unit.uniform);

    for (let i = 0; i < BARRACKS_SLOTS.length; i++) {
      const slot = BARRACKS_SLOTS[i];
      const rig = buildSoldierMesh(unit.uniform, activePalette, sharedGeos, {
        pose: slot.pose,
        withRifle: slot.withRifle ?? true,
        castShadow: !isSoftwareGl && i % 2 === 0,
      });
      rig.root.position.set(slot.x, slot.seatY ?? 0, slot.z);
      rig.root.rotation.y = slot.yaw;
      soldierGroup.add(rig.root);
      soldiers.push({ rig, slot });
    }
  }

  setUnit('uk_ww2_infantry');

  function update(_dt: number, elapsedSec: number): void {
    for (let i = 0; i < soldiers.length; i++) {
      const { rig, slot } = soldiers[i];
      const t = elapsedSec + slot.phase;
      const breath = Math.sin(t * 1.45);
      rig.joints.pelvis.position.y = rig.baseY + breath * 0.008;
      rig.joints.chest.rotation.x = breath * 0.022 + (slot.pose === 'sit' ? 0.04 : 0);
      rig.joints.chest.rotation.y = Math.sin(t * 0.48 + slot.phase) * 0.05;
      rig.head.rotation.y = Math.sin(t * 0.72 + slot.phase) * 0.22;
      rig.head.rotation.x = Math.sin(t * 0.55) * 0.06;
    }
  }

  function dispose(): void {
    soldierGroup.clear();
    activePalette?.dispose();
    sharedGeos.dispose();
    for (const g of geos) g.dispose();
    for (const m of mats) m.dispose();
    for (const d of disposables) d.dispose();
  }

  return {
    scene,
    soldierCount: BARRACKS_SLOTS.length,
    setUnit,
    update,
    dispose,
  };
}
