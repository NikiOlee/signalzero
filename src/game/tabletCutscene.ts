import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export type TabletCutsceneMode = 'intro' | 'reconnect';
export type TabletCutscenePhase = 'idle' | 'no_signal' | 'cabin' | 'zoom' | 'handoff';

export interface TabletCutsceneState {
  active: boolean;
  mode: TabletCutsceneMode;
  phase: TabletCutscenePhase;
  /** True when the 3D helicopter cabin scene should be rendered to the main viewport. */
  renderCabin: boolean;
  /** True when the full-screen NO SIGNAL overlay should be visible. */
  noSignalVisible: boolean;
  /** 0..1 intensity of full-screen NO SIGNAL static overlay. */
  noSignalAlpha: number;
  /** 0..1 quick digital fade opacity during the seamless screen->battlefield handoff. */
  fadeAlpha: number;
  /** True on the single frame when switching channel from dead soldier to next living ally. */
  justSwitchedChannel: boolean;
  /** True on the single frame when the cutscene completes and hands control to the player. */
  justFinished: boolean;
  /** Progress 0..1 inside the active cutscene. */
  progress: number;
}

export interface TabletCutsceneController {
  readonly scene: THREE.Scene;
  readonly feedTexture: THREE.Texture;
  readonly feedTarget: THREE.WebGLRenderTarget;
  readonly feedAspect: number;
  isActive(): boolean;
  isSceneVisible(): boolean;
  start(mode: TabletCutsceneMode, feedUnitLabel: string): void;
  setFeedLabel(label: string): void;
  stop(): void;
  /**
   * Advances cutscene timeline, animates helicopter rotor/vibration/operator hands,
   * updates the tablet overlay canvas, and positions `cam` when inside the cabin.
   */
  update(dt: number, cam: THREE.PerspectiveCamera, elapsedTotal: number): TabletCutsceneState;
  dispose(): void;
}

const INTRO_DUR = {
  cabinHold: 0.95,
  zoomEnd: 2.95,
  total: 3.2,
};

const RECONNECT_DUR = {
  noSignalEnd: 1.25,
  switchAt: 2.15,
  zoomStart: 2.65,
  zoomEnd: 3.75,
  total: 4.0,
};

const SCREEN_W = 0.48;
const SCREEN_H = 0.27;
const SCREEN_ASPECT = SCREEN_W / SCREEN_H;

function smootherstep(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * x * (x * (x * 6 - 15) + 10);
}

function makeDiamondPlateTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#25282c';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle grunge streaks
  for (let i = 0; i < 40; i++) {
    const x = (i * 53) % 256;
    const y = (i * 97) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.22)' : 'rgba(255,255,255,0.04)';
    ctx.fillRect(x, y, 26, 3);
  }

  // Diamond tread pattern
  ctx.strokeStyle = '#3b4047';
  ctx.lineWidth = 2.5;
  for (let y = 16; y < 256; y += 32) {
    for (let x = 16; x < 256; x += 32) {
      const flip = ((x + y) / 32) % 2 === 0;
      ctx.beginPath();
      if (flip) {
        ctx.moveTo(x - 6, y - 4);
        ctx.lineTo(x + 6, y + 4);
      } else {
        ctx.moveTo(x + 6, y - 4);
        ctx.lineTo(x - 6, y + 4);
      }
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 5);
  tex.anisotropy = maxAniso;
  return tex;
}

function makeSkyHorizonTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#465466');
  grad.addColorStop(0.42, '#697886');
  grad.addColorStop(0.58, '#8a9296');
  grad.addColorStop(0.63, '#4c4e48');
  grad.addColorStop(1.0, '#2a2d27');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Soft cloud banks
  for (let i = 0; i < 24; i++) {
    const cx = ((i * 79) % 512);
    const cy = 32 + ((i * 41) % 90);
    const rw = 55 + (i % 4) * 24;
    const rh = 12 + (i % 3) * 7;
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, rw);
    g.addColorStop(0, 'rgba(220,226,232,0.22)');
    g.addColorStop(1, 'rgba(220,226,232,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - rw, cy - rh, rw * 2, rh * 2);
  }

  // Distant ridge silhouette
  ctx.fillStyle = '#3c403a';
  ctx.beginPath();
  ctx.moveTo(0, 165);
  for (let x = 0; x <= 512; x += 32) {
    const h = 152 + Math.sin(x * 0.04) * 9 + Math.cos(x * 0.11) * 5;
    ctx.lineTo(x, h);
  }
  ctx.lineTo(512, 256);
  ctx.lineTo(0, 256);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

function makeBezelLabelTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1b1e22';
  ctx.fillRect(0, 0, 512, 64);
  ctx.fillStyle = '#8b9299';
  ctx.font = 'bold 18px ui-monospace, monospace';
  ctx.fillText('MK-IV FIELD TERMINAL', 18, 38);
  ctx.fillStyle = '#e08e26';
  ctx.fillRect(434, 24, 16, 16);
  ctx.fillStyle = '#52c96c';
  ctx.fillRect(462, 24, 16, 16);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createTabletCutscene(
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean,
): TabletCutsceneController {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1b2025);
  scene.fog = new THREE.FogExp2(0x1c2228, 0.08);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  pmrem.dispose();

  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  // Live battlefield render target projected onto the 3D tablet screen
  const rtW = isSoftwareGl ? 384 : 640;
  const rtH = isSoftwareGl ? 216 : 360;
  const feedTarget = new THREE.WebGLRenderTarget(rtW, rtH, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
    stencilBuffer: false,
  });
  feedTarget.texture.colorSpace = THREE.SRGBColorSpace;

  // Dynamic overlay canvas drawn right on top of the live feed texture on the tablet
  const overlayCanvas = document.createElement('canvas');
  overlayCanvas.width = 512;
  overlayCanvas.height = 288;
  const octx = overlayCanvas.getContext('2d')!;
  const overlayTex = new THREE.CanvasTexture(overlayCanvas);
  overlayTex.colorSpace = THREE.SRGBColorSpace;
  overlayTex.anisotropy = maxAniso;

  const disposables: Array<{ dispose: () => void }> = [feedTarget, overlayTex, envRT];
  const track = <T extends { dispose: () => void }>(x: T): T => {
    disposables.push(x);
    return x;
  };

  // === Lighting: cool overcast door light + warm tactical amber cabin glow + rotor flicker ===
  const hemi = new THREE.HemisphereLight(0x88a0b8, 0x262925, 0.9);
  scene.add(hemi);

  const doorLight = new THREE.DirectionalLight(0xc8d8ea, 1.85);
  doorLight.position.set(4.5, 2.2, 0.6);
  scene.add(doorLight);

  const cabinAmber = new THREE.PointLight(0xe08e26, 2.4, 7.5, 1.4);
  cabinAmber.position.set(-0.35, 1.52, -0.75);
  scene.add(cabinAmber);

  const cabinRed = new THREE.PointLight(0xc83e26, 1.6, 5.5, 1.4);
  cabinRed.position.set(0.0, 1.6, -2.0);
  scene.add(cabinRed);

  const screenBounce = new THREE.PointLight(0x7fb49a, 0.7, 2.0, 1.6);
  screenBounce.position.set(0.0, 1.18, -0.34);
  scene.add(screenBounce);

  // === Shared PBR Materials ===
  const floorTex = track(makeDiamondPlateTexture(maxAniso));
  const skyTex = track(makeSkyHorizonTexture(maxAniso));
  const bezelLabelTex = track(makeBezelLabelTexture(maxAniso));

  const matHull = track(new THREE.MeshStandardMaterial({ color: 0x2f342f, roughness: 0.78, metalness: 0.35 }));
  const matRib = track(new THREE.MeshStandardMaterial({ color: 0x222624, roughness: 0.56, metalness: 0.62 }));
  const matFloor = track(new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.52, metalness: 0.66 }));
  const matCeiling = track(new THREE.MeshStandardMaterial({ color: 0x353732, roughness: 0.9, metalness: 0.1 }));
  const matSeat = track(new THREE.MeshStandardMaterial({ color: 0x4b4c3d, roughness: 0.92, metalness: 0.04 }));
  const matMetalDark = track(new THREE.MeshStandardMaterial({ color: 0x1a1d20, roughness: 0.35, metalness: 0.85 }));
  const matCrate = track(new THREE.MeshStandardMaterial({ color: 0x4c523a, roughness: 0.82, metalness: 0.14 }));
  const matAmberGlow = track(new THREE.MeshBasicMaterial({ color: 0xf5a236 }));
  const matRedGlow = track(new THREE.MeshBasicMaterial({ color: 0xd9432b }));
  const matGreenLed = track(new THREE.MeshBasicMaterial({ color: 0x52c96c }));
  const matUniform = track(new THREE.MeshStandardMaterial({ color: 0x4e4a38, roughness: 0.9, metalness: 0.02 }));
  const matGlove = track(new THREE.MeshStandardMaterial({ color: 0x262421, roughness: 0.8, metalness: 0.08 }));
  const matRubber = track(new THREE.MeshStandardMaterial({ color: 0x16181b, roughness: 0.72, metalness: 0.22 }));
  const matTabletBody = track(new THREE.MeshStandardMaterial({ color: 0x262a2e, roughness: 0.42, metalness: 0.68 }));

  // === Helicopter Cabin Root (vibrates slightly during flight) ===
  const cabinRoot = new THREE.Group();
  scene.add(cabinRoot);

  // Floor deck
  const floorMesh = new THREE.Mesh(track(new THREE.BoxGeometry(2.6, 0.08, 4.8)), matFloor);
  floorMesh.position.set(0, 0, -1.3);
  cabinRoot.add(floorMesh);

  // Ceiling panel
  const ceilMesh = new THREE.Mesh(track(new THREE.BoxGeometry(2.4, 0.1, 4.8)), matCeiling);
  ceilMesh.position.set(0, 1.98, -1.3);
  cabinRoot.add(ceilMesh);

  // Left solid fuselage wall with recessed window
  const leftWallLower = new THREE.Mesh(track(new THREE.BoxGeometry(0.1, 1.05, 4.8)), matHull);
  leftWallLower.position.set(-1.24, 0.56, -1.3);
  cabinRoot.add(leftWallLower);

  const leftWallUpper = new THREE.Mesh(track(new THREE.BoxGeometry(0.1, 0.45, 4.8)), matHull);
  leftWallUpper.position.set(-1.24, 1.74, -1.3);
  cabinRoot.add(leftWallUpper);

  const leftPillarF = new THREE.Mesh(track(new THREE.BoxGeometry(0.12, 0.52, 1.6)), matHull);
  leftPillarF.position.set(-1.24, 1.3, -2.9);
  cabinRoot.add(leftPillarF);

  const leftPillarB = new THREE.Mesh(track(new THREE.BoxGeometry(0.12, 0.52, 1.9)), matHull);
  leftPillarB.position.set(-1.24, 1.3, 0.15);
  cabinRoot.add(leftPillarB);

  // Window frame trim on left side
  const winGlassMat = track(new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.DoubleSide }));
  const leftWinSky = new THREE.Mesh(track(new THREE.PlaneGeometry(1.4, 0.56)), winGlassMat);
  leftWinSky.rotation.y = Math.PI / 2;
  leftWinSky.position.set(-1.32, 1.3, -1.45);
  cabinRoot.add(leftWinSky);

  // Right fuselage wall with wide open sliding door (-1.85 .. -0.35)
  const rightWallFront = new THREE.Mesh(track(new THREE.BoxGeometry(0.1, 1.96, 1.85)), matHull);
  rightWallFront.position.set(1.24, 0.98, -2.78);
  cabinRoot.add(rightWallFront);

  const rightWallBack = new THREE.Mesh(track(new THREE.BoxGeometry(0.1, 1.96, 1.45)), matHull);
  rightWallBack.position.set(1.24, 0.98, 0.37);
  cabinRoot.add(rightWallBack);

  const doorHeader = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 0.22, 1.6)), matRib);
  doorHeader.position.set(1.22, 1.86, -1.1);
  cabinRoot.add(doorHeader);

  const doorSill = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.1, 1.6)), matMetalDark);
  doorSill.position.set(1.22, 0.08, -1.1);
  cabinRoot.add(doorSill);

  // Forward cockpit bulkhead with armored cockpit doorway & glowing amber instrument bar
  const bulkhead = new THREE.Mesh(track(new THREE.BoxGeometry(2.55, 1.98, 0.12)), matHull);
  bulkhead.position.set(0, 0.99, -3.55);
  cabinRoot.add(bulkhead);

  const dashBox = new THREE.Mesh(track(new THREE.BoxGeometry(1.2, 0.52, 0.24)), matMetalDark);
  dashBox.position.set(0, 0.9, -3.38);
  cabinRoot.add(dashBox);

  const dashStrip = new THREE.Mesh(track(new THREE.BoxGeometry(0.88, 0.06, 0.03)), matAmberGlow);
  dashStrip.position.set(0, 1.06, -3.25);
  cabinRoot.add(dashStrip);

  const dashLed = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.04, 0.03)), matGreenLed);
  dashLed.position.set(-0.32, 0.94, -3.25);
  cabinRoot.add(dashLed);

  // Structural fuselage ribs & overhead lighting strips
  const ribZList = [-3.1, -2.35, -1.6, -0.85, -0.1, 0.65];
  for (const rz of ribZList) {
    const topRib = new THREE.Mesh(track(new THREE.BoxGeometry(2.38, 0.08, 0.08)), matRib);
    topRib.position.set(0, 1.9, rz);
    cabinRoot.add(topRib);

    const leftRib = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 1.92, 0.08)), matRib);
    leftRib.position.set(-1.16, 0.96, rz);
    cabinRoot.add(leftRib);

    if (rz < -1.9 || rz > -0.3) {
      const rightRib = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 1.92, 0.08)), matRib);
      rightRib.position.set(1.16, 0.96, rz);
      cabinRoot.add(rightRib);
    }
  }

  // Overhead grab rails
  const railGeo = track(new THREE.CylinderGeometry(0.018, 0.018, 3.4, 8));
  for (const rx of [-0.62, 0.62]) {
    const rail = new THREE.Mesh(railGeo, matMetalDark);
    rail.rotation.x = Math.PI / 2;
    rail.position.set(rx, 1.78, -1.35);
    cabinRoot.add(rail);
  }

  // Cabin ceiling tactical light fixtures
  const lampStrip1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.03, 0.06)), matAmberGlow);
  lampStrip1.position.set(0, 1.92, -0.95);
  cabinRoot.add(lampStrip1);
  const lampStrip2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.03, 0.05)), matRedGlow);
  lampStrip2.position.set(0, 1.92, -2.25);
  cabinRoot.add(lampStrip2);

  // Opposite troop bench (front-left & front-right) + ammo crates strapped to deck
  const leftBench = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.08, 2.2)), matSeat);
  leftBench.position.set(-0.92, 0.48, -1.85);
  cabinRoot.add(leftBench);
  const leftBack = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.56, 2.2)), matSeat);
  leftBack.position.set(-1.12, 0.82, -1.85);
  cabinRoot.add(leftBack);

  const crate1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.56, 0.34, 0.72)), matCrate);
  crate1.position.set(-0.42, 0.21, -2.15);
  crate1.rotation.y = 0.08;
  cabinRoot.add(crate1);

  const crate2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.44, 0.28, 0.52)), matCrate);
  crate2.position.set(0.54, 0.18, -2.2);
  crate2.rotation.y = -0.14;
  cabinRoot.add(crate2);

  // Backdrop sky outside open right cargo door + passing clouds
  const skyPlaneMat = track(new THREE.MeshBasicMaterial({ map: skyTex }));
  const skyBackdrop = new THREE.Mesh(track(new THREE.PlaneGeometry(14, 6)), skyPlaneMat);
  skyBackdrop.rotation.y = -Math.PI / 2;
  skyBackdrop.position.set(3.8, 1.35, -1.2);
  cabinRoot.add(skyBackdrop);

  // Spinning rotor blade shadow bar crossing over top of open door
  const rotorPivot = new THREE.Group();
  rotorPivot.position.set(1.6, 2.28, -1.1);
  const rotorBlade = new THREE.Mesh(track(new THREE.BoxGeometry(5.4, 0.04, 0.32)), matMetalDark);
  rotorPivot.add(rotorBlade);
  cabinRoot.add(rotorPivot);

  // === Player Legs (seated at rear-center facing -Z) ===
  const kneesGroup = new THREE.Group();
  kneesGroup.position.set(0, 0.55, -0.58);
  const thighGeo = track(new THREE.CapsuleGeometry(0.11, 0.42, 5, 10));
  for (const sx of [-0.18, 0.18]) {
    const thigh = new THREE.Mesh(thighGeo, matUniform);
    thigh.rotation.x = Math.PI / 2 - 0.12;
    thigh.position.set(sx, 0, 0.16);
    kneesGroup.add(thigh);
  }
  cabinRoot.add(kneesGroup);

  // === Tactical Tablet Assembly (held directly in front of player's eyes) ===
  const tabletRig = new THREE.Group();
  tabletRig.position.set(0, 1.12, -0.52);
  tabletRig.rotation.x = -0.26;
  cabinRoot.add(tabletRig);

  // Outer armored rubber bumper frame (composite multi-part)
  const tabletBody = new THREE.Mesh(
    track(new THREE.BoxGeometry(SCREEN_W + 0.08, SCREEN_H + 0.08, 0.032)),
    matTabletBody,
  );
  tabletRig.add(tabletBody);

  // Corner bumper guards
  const bumperGeo = track(new THREE.BoxGeometry(0.055, 0.055, 0.042));
  for (const bx of [-1, 1]) {
    for (const by of [-1, 1]) {
      const bumper = new THREE.Mesh(bumperGeo, matRubber);
      bumper.position.set(bx * (SCREEN_W * 0.5 + 0.024), by * (SCREEN_H * 0.5 + 0.024), 0.002);
      tabletRig.add(bumper);
    }
  }

  // Top ruggedized tactical stub antenna
  const antBase = new THREE.Mesh(track(new THREE.CylinderGeometry(0.012, 0.015, 0.03, 8)), matMetalDark);
  antBase.position.set(SCREEN_W * 0.36, SCREEN_H * 0.5 + 0.052, -0.005);
  tabletRig.add(antBase);
  const antRod = new THREE.Mesh(track(new THREE.CylinderGeometry(0.006, 0.009, 0.11, 8)), matRubber);
  antRod.position.set(SCREEN_W * 0.36, SCREEN_H * 0.5 + 0.115, -0.005);
  tabletRig.add(antRod);

  // Bottom engraved label strip on bezel
  const labelStrip = new THREE.Mesh(
    track(new THREE.PlaneGeometry(SCREEN_W * 0.82, 0.028)),
    track(new THREE.MeshBasicMaterial({ map: bezelLabelTex })),
  );
  labelStrip.position.set(0, -SCREEN_H * 0.5 - 0.021, 0.018);
  tabletRig.add(labelStrip);

  // Status LED on top right bezel
  const statusLedMat = track(new THREE.MeshBasicMaterial({ color: 0x52c96c }));
  const statusLed = new THREE.Mesh(track(new THREE.BoxGeometry(0.016, 0.009, 0.005)), statusLedMat);
  statusLed.position.set(SCREEN_W * 0.45, SCREEN_H * 0.5 + 0.02, 0.018);
  tabletRig.add(statusLed);

  // Live battlefield screen plane (unlit basic material so colors match main viewport 1:1!)
  const screenFeedMat = track(
    new THREE.MeshBasicMaterial({
      map: feedTarget.texture,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const screenFeedMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(SCREEN_W, SCREEN_H)), screenFeedMat);
  screenFeedMesh.position.z = 0.0175;
  tabletRig.add(screenFeedMesh);

  // Tactical glass/HUD overlay plane positioned cleanly in front of live feed
  const screenOverlayMat = track(
    new THREE.MeshBasicMaterial({
      map: overlayTex,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  const screenOverlayMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(SCREEN_W, SCREEN_H)), screenOverlayMat);
  screenOverlayMesh.position.z = 0.019;
  screenOverlayMesh.renderOrder = 2;
  tabletRig.add(screenOverlayMesh);

  // Operator arms + gloved hands gripping both sides of tablet
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-SCREEN_W * 0.5 - 0.045, -0.02, 0.025);
  const leftHand = new THREE.Mesh(track(new THREE.BoxGeometry(0.068, 0.11, 0.065)), matGlove);
  leftArmPivot.add(leftHand);
  const leftThumb = new THREE.Mesh(track(new THREE.BoxGeometry(0.032, 0.045, 0.022)), matGlove);
  leftThumb.position.set(0.035, 0.022, 0.016);
  leftArmPivot.add(leftThumb);
  const leftSleeve = new THREE.Mesh(track(new THREE.CylinderGeometry(0.052, 0.062, 0.42, 8)), matUniform);
  leftSleeve.rotation.set(Math.PI * 0.45, 0, 0.42);
  leftSleeve.position.set(-0.08, -0.14, 0.16);
  leftArmPivot.add(leftSleeve);
  tabletRig.add(leftArmPivot);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(SCREEN_W * 0.5 + 0.045, -0.02, 0.025);
  const rightHand = new THREE.Mesh(track(new THREE.BoxGeometry(0.068, 0.11, 0.065)), matGlove);
  rightArmPivot.add(rightHand);
  const rightFinger = new THREE.Mesh(track(new THREE.BoxGeometry(0.028, 0.058, 0.022)), matGlove);
  rightFinger.position.set(-0.034, 0.024, 0.018);
  rightArmPivot.add(rightFinger);
  const rightSleeve = new THREE.Mesh(track(new THREE.CylinderGeometry(0.052, 0.062, 0.42, 8)), matUniform);
  rightSleeve.rotation.set(Math.PI * 0.45, 0, -0.42);
  rightSleeve.position.set(0.08, -0.14, 0.16);
  rightArmPivot.add(rightSleeve);
  tabletRig.add(rightArmPivot);

  // Reusable math helpers (zero per-frame GC allocations)
  const _screenCenter = new THREE.Vector3();
  const _screenNormal = new THREE.Vector3();
  const _camStart = new THREE.Vector3();
  const _camEnd = new THREE.Vector3();
  const _camLookStart = new THREE.Vector3();
  const _camPos = new THREE.Vector3();
  const _camLook = new THREE.Vector3();
  const _camUp = new THREE.Vector3();

  // State machine
  let active = false;
  let mode: TabletCutsceneMode = 'intro';
  let elapsed = 0;
  let feedUnitLabel = 'UNIT-01';
  let channelSwitched = false;
  let lastCanvasStamp = -1;

  function drawTabletOverlay(phase: TabletCutscenePhase, tSec: number, lostSignal: boolean, switching: boolean) {
    octx.clearRect(0, 0, 512, 288);

    if (lostSignal) {
      // Dark noisy NO SIGNAL backdrop inside the tablet screen
      octx.fillStyle = 'rgba(10, 12, 14, 0.92)';
      octx.fillRect(0, 0, 512, 288);
      for (let y = 0; y < 288; y += 6) {
        const lum = Math.floor(28 + Math.random() * 68);
        const alpha = 0.14 + Math.random() * 0.25;
        octx.fillStyle = `rgba(${lum},${lum},${lum},${alpha.toFixed(2)})`;
        octx.fillRect(0, y, 512, 3);
      }
      octx.strokeStyle = 'rgba(218, 66, 48, 0.72)';
      octx.lineWidth = 3;
      octx.strokeRect(16, 16, 480, 256);

      octx.fillStyle = '#e6422c';
      octx.font = 'bold 42px ui-monospace, monospace';
      octx.textAlign = 'center';
      octx.textBaseline = 'middle';
      octx.fillText('NO SIGNAL', 256, 134);

      octx.fillStyle = '#e08e26';
      octx.font = 'bold 14px ui-monospace, monospace';
      octx.fillText('SEARCHING FEED...', 256, 178);
      octx.textAlign = 'left';
      return;
    }

    if (switching) {
      octx.fillStyle = 'rgba(18, 22, 24, 0.56)';
      octx.fillRect(0, 0, 512, 288);
      octx.fillStyle = 'rgba(224, 142, 38, 0.28)';
      const barY = (tSec * 220) % 288;
      octx.fillRect(0, barY, 512, 16);
    }

    // Subtle tactical scanlines & corner reticle (faded out to 0 before zoom ends!)
    octx.fillStyle = 'rgba(0, 0, 0, 0.12)';
    for (let y = 0; y < 288; y += 4) {
      octx.fillRect(0, y, 512, 1);
    }

    // Corner brackets
    octx.strokeStyle = phase === 'zoom' ? 'rgba(224, 142, 38, 0.55)' : 'rgba(104, 220, 128, 0.78)';
    octx.lineWidth = 2.5;
    const m = 18;
    const b = 22;
    octx.beginPath();
    octx.moveTo(m, m + b); octx.lineTo(m, m); octx.lineTo(m + b, m);
    octx.moveTo(512 - m - b, m); octx.lineTo(512 - m, m); octx.lineTo(512 - m, m + b);
    octx.moveTo(m, 288 - m - b); octx.lineTo(m, 288 - m); octx.lineTo(m + b, 288 - m);
    octx.moveTo(512 - m - b, 288 - m); octx.lineTo(512 - m, 288 - m); octx.lineTo(512 - m, 288 - m - b);
    octx.stroke();

    // Small top tactical channel tag
    octx.fillStyle = 'rgba(16, 18, 22, 0.65)';
    octx.fillRect(28, 26, 164, 24);
    octx.fillStyle = switching ? '#e08e26' : '#63dc84';
    octx.font = 'bold 13px ui-monospace, monospace';
    octx.textBaseline = 'middle';
    octx.fillText(switching ? 'SYNC // ' + feedUnitLabel : 'LIVE // ' + feedUnitLabel, 36, 38);

    // Subtle REC dot (static geometric indicator)
    octx.fillStyle = switching ? '#e08e26' : '#d8402e';
    octx.fillRect(468, 32, 10, 10);
  }

  return {
    scene,
    feedTexture: feedTarget.texture,
    feedTarget,
    feedAspect: SCREEN_ASPECT,

    isActive() {
      return active;
    },

    isSceneVisible() {
      if (!active) return false;
      if (mode === 'reconnect' && elapsed < RECONNECT_DUR.noSignalEnd) return false;
      return true;
    },

    start(nextMode: TabletCutsceneMode, label: string) {
      active = true;
      mode = nextMode;
      elapsed = 0;
      feedUnitLabel = label;
      channelSwitched = false;
      lastCanvasStamp = -1;
      screenOverlayMat.opacity = 1;
      rightArmPivot.position.set(SCREEN_W * 0.5 + 0.045, -0.02, 0.025);
      rightArmPivot.rotation.set(0, 0, 0);
      statusLedMat.color.setHex(nextMode === 'reconnect' ? 0xd9432b : 0x52c96c);
    },

    setFeedLabel(label: string) {
      feedUnitLabel = label;
      lastCanvasStamp = -1;
    },

    stop() {
      active = false;
      elapsed = 0;
      channelSwitched = false;
    },

    update(dt: number, cam: THREE.PerspectiveCamera, elapsedTotal: number): TabletCutsceneState {
      if (!active) {
        return {
          active: false,
          mode,
          phase: 'idle',
          renderCabin: false,
          noSignalVisible: false,
          noSignalAlpha: 0,
          fadeAlpha: 0,
          justSwitchedChannel: false,
          justFinished: false,
          progress: 0,
        };
      }

      elapsed += Math.min(dt, 0.1);

      // Continuous helicopter vibration & rotor spin
      rotorPivot.rotation.y += dt * 26.0;
      skyTex.offset.x = (elapsedTotal * 0.022) % 1;
      doorLight.intensity = 1.68 + Math.sin(elapsedTotal * 52.0) * 0.28;

      const vibX = Math.sin(elapsedTotal * 37.0) * 0.0028;
      const vibY = Math.cos(elapsedTotal * 43.0) * 0.0032;
      cabinRoot.position.set(vibX, vibY, 0);
      cabinRoot.rotation.z = Math.sin(elapsedTotal * 1.4) * 0.012;

      let phase: TabletCutscenePhase = 'cabin';
      let renderCabin = true;
      let noSignalVisible = false;
      let noSignalAlpha = 0;
      let fadeAlpha = 0;
      let justSwitchedChannel = false;
      let justFinished = false;
      let zoomT = 0;
      let overlayAlpha = 1;
      let lostSignalOnTablet = false;
      let switchingOnTablet = false;

      const total = mode === 'intro' ? INTRO_DUR.total : RECONNECT_DUR.total;
      const progress = Math.max(0, Math.min(1, elapsed / total));

      if (mode === 'intro') {
        if (elapsed < INTRO_DUR.cabinHold) {
          phase = 'cabin';
          zoomT = 0;
          overlayAlpha = 1;
          statusLedMat.color.setHex(0x52c96c);
        } else if (elapsed < INTRO_DUR.zoomEnd) {
          phase = 'zoom';
          const raw = (elapsed - INTRO_DUR.cabinHold) / (INTRO_DUR.zoomEnd - INTRO_DUR.cabinHold);
          zoomT = smootherstep(raw);
          // Fade out tablet reticle/text smoothly so final fullscreen frame has ZERO tablet elements
          overlayAlpha = 1 - smootherstep((raw - 0.18) / 0.58);
          statusLedMat.color.setHex(0x52c96c);
        } else if (elapsed < INTRO_DUR.total) {
          phase = 'handoff';
          zoomT = 1;
          overlayAlpha = 0;
          const f = (elapsed - INTRO_DUR.zoomEnd) / (INTRO_DUR.total - INTRO_DUR.zoomEnd);
          fadeAlpha = Math.sin(Math.min(1, f) * Math.PI) * 0.28;
        } else {
          active = false;
          justFinished = true;
          return {
            active: false,
            mode,
            phase: 'idle',
            renderCabin: false,
            noSignalVisible: false,
            noSignalAlpha: 0,
            fadeAlpha: 0,
            justSwitchedChannel: false,
            justFinished: true,
            progress: 1,
          };
        }
        // Subtle breathing grip on hands
        rightArmPivot.position.set(SCREEN_W * 0.5 + 0.045, -0.02 + Math.sin(elapsedTotal * 2.1) * 0.003, 0.025);
        rightArmPivot.rotation.set(0, 0, 0);
      } else {
        // Reconnect flow: NO SIGNAL -> Cabin tap to switch soldier -> Zoom into full screen -> Handoff
        if (elapsed < RECONNECT_DUR.noSignalEnd) {
          phase = 'no_signal';
          renderCabin = false;
          noSignalVisible = true;
          noSignalAlpha = elapsed < 0.15 ? elapsed / 0.15 : 1;
          statusLedMat.color.setHex(0xd9432b);
          lostSignalOnTablet = true;
        } else if (elapsed < RECONNECT_DUR.zoomStart) {
          phase = 'cabin';
          renderCabin = true;
          // Brief wipe fade out of NO SIGNAL static into the helicopter cabin
          const intoCabin = (elapsed - RECONNECT_DUR.noSignalEnd) / 0.2;
          if (intoCabin < 1) {
            noSignalVisible = true;
            noSignalAlpha = 1 - intoCabin;
          }

          if (elapsed < RECONNECT_DUR.switchAt) {
            lostSignalOnTablet = true;
            statusLedMat.color.setHex(0xd9432b);
            // Operator's right hand raises and sweeps over the tablet to tap the next camera feed!
            const reach = Math.min(1, Math.max(0, (elapsed - (RECONNECT_DUR.noSignalEnd + 0.18)) / 0.65));
            const s = smootherstep(reach);
            rightArmPivot.position.set(
              THREE.MathUtils.lerp(SCREEN_W * 0.5 + 0.045, 0.08, s),
              THREE.MathUtils.lerp(-0.02, -0.04 + Math.sin(s * Math.PI) * 0.045, s),
              THREE.MathUtils.lerp(0.025, 0.085 - Math.sin(s * Math.PI) * 0.04, s),
            );
            rightArmPivot.rotation.set(0, 0, s * 0.28);
          } else {
            if (!channelSwitched) {
              channelSwitched = true;
              justSwitchedChannel = true;
            }
            switchingOnTablet = true;
            statusLedMat.color.setHex(elapsed > RECONNECT_DUR.switchAt + 0.22 ? 0x52c96c : 0xe08e26);
            // Hand slides back onto the right side grip after tapping
            const ret = Math.min(1, (elapsed - RECONNECT_DUR.switchAt) / 0.42);
            const s = smootherstep(ret);
            rightArmPivot.position.set(
              THREE.MathUtils.lerp(0.08, SCREEN_W * 0.5 + 0.045, s),
              THREE.MathUtils.lerp(-0.04, -0.02, s),
              THREE.MathUtils.lerp(0.085, 0.025, s),
            );
            rightArmPivot.rotation.set(0, 0, (1 - s) * 0.28);
          }
        } else if (elapsed < RECONNECT_DUR.zoomEnd) {
          phase = 'zoom';
          const raw = (elapsed - RECONNECT_DUR.zoomStart) / (RECONNECT_DUR.zoomEnd - RECONNECT_DUR.zoomStart);
          zoomT = smootherstep(raw);
          overlayAlpha = 1 - smootherstep((raw - 0.14) / 0.54);
          statusLedMat.color.setHex(0x52c96c);
          rightArmPivot.position.set(SCREEN_W * 0.5 + 0.045, -0.02, 0.025);
          rightArmPivot.rotation.set(0, 0, 0);
        } else if (elapsed < RECONNECT_DUR.total) {
          phase = 'handoff';
          zoomT = 1;
          overlayAlpha = 0;
          const f = (elapsed - RECONNECT_DUR.zoomEnd) / (RECONNECT_DUR.total - RECONNECT_DUR.zoomEnd);
          fadeAlpha = Math.sin(Math.min(1, f) * Math.PI) * 0.28;
        } else {
          active = false;
          justFinished = true;
          return {
            active: false,
            mode,
            phase: 'idle',
            renderCabin: false,
            noSignalVisible: false,
            noSignalAlpha: 0,
            fadeAlpha: 0,
            justSwitchedChannel: false,
            justFinished: true,
            progress: 1,
          };
        }
      }

      // Redraw overlay canvas periodically (saves CPU while keeping static flicker crisp)
      const stamp = Math.floor(elapsedTotal * 18);
      if (stamp !== lastCanvasStamp) {
        lastCanvasStamp = stamp;
        drawTabletOverlay(phase, elapsedTotal, lostSignalOnTablet, switchingOnTablet);
        overlayTex.needsUpdate = true;
      }
      screenOverlayMat.opacity = Math.max(0, Math.min(1, overlayAlpha));
      screenOverlayMesh.visible = screenOverlayMat.opacity > 0.01;
      screenFeedMesh.visible = !lostSignalOnTablet;

      // Exact perpendicular zoom-in math so tablet screen covers 100% of viewport with ZERO bezel left!
      tabletRig.updateMatrixWorld(true);
      _screenCenter.set(0, 0, 0.018).applyMatrix4(tabletRig.matrixWorld);
      _screenNormal.set(0, 0, 1).transformDirection(tabletRig.matrixWorld).normalize();
      _camUp.set(0, 1, 0).transformDirection(tabletRig.matrixWorld).normalize();

      const startFov = 58;
      const endFov = 48;
      cam.near = 0.02;
      cam.fov = THREE.MathUtils.lerp(startFov, endFov, zoomT);
      cam.updateProjectionMatrix();

      const fovRad = THREE.MathUtils.degToRad(endFov);
      const halfTan = Math.tan(fovRad * 0.5);
      const distH = (SCREEN_H * 0.5) / halfTan;
      const distW = (SCREEN_W * 0.5) / (halfTan * Math.max(0.5, cam.aspect));
      // 0.94 multiplier pushes all four tablet bezel edges cleanly outside the viewport
      // while staying >10x ahead of cam.near (0.02) so the screen never clips!
      const dEnd = Math.max(0.08, Math.min(distH, distW) * 0.94);

      _camStart.set(0.03 + Math.sin(elapsedTotal * 1.1) * 0.012, 1.32 + Math.cos(elapsedTotal * 1.6) * 0.008, 0.06);
      _camLookStart.set(0.02, 1.11, -0.58);
      _camEnd.copy(_screenCenter).addScaledVector(_screenNormal, dEnd);

      _camPos.lerpVectors(_camStart, _camEnd, zoomT);
      _camLook.lerpVectors(_camLookStart, _screenCenter, zoomT);

      cam.position.copy(_camPos);
      cam.up.lerpVectors(THREE.Object3D.DEFAULT_UP, _camUp, zoomT).normalize();
      cam.lookAt(_camLook);

      return {
        active: true,
        mode,
        phase,
        renderCabin,
        noSignalVisible,
        noSignalAlpha,
        fadeAlpha,
        justSwitchedChannel,
        justFinished,
        progress,
      };
    },

    dispose() {
      for (const item of disposables) item.dispose();
    },
  };
}
