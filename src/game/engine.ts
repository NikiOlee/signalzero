import * as THREE from 'three';
import { createTrenchesWorld } from './trenches';
import { createBarracksShowcase } from './barracksStage';
import { createTabletCutscene } from './tabletCutscene';
import { InfantryBattleController } from './infantryBattle';
import {
  buildFirstPersonViewmodel,
  buildSoldierMesh,
  createSoldierPalette,
  createSoldierSharedGeos,
  getBarracksUnit,
  getInfantryRole,
  getSelectedBarracksUnitId,
  setSelectedBarracksUnitId,
  setSoldierWeaponSlotVisible,
  updateSoldierSkeleton,
  type FirstPersonViewmodel,
  type InfantryRoleId,
  type InfantryWeaponSlot,
  type SoldierMaterialPalette,
  type SoldierRig,
} from './infantry';
import { isBloodAllowedByAge, subscribeAgeGate } from './ageGate';
import { AudioSys } from './audio';
import { getSettings, type GameSettings } from './settings';
import { t } from './i18n';

export type ScreenId = 'menu' | 'barracks' | 'role' | 'play' | 'pause' | 'end';

export interface SignalZeroEngine {
  isTouchDevice: boolean;
  openBarracks: () => void;
  closeBarracks: () => void;
  selectUnit: (unitId: string) => void;
  openRolePicker: () => void;
  closeRolePicker: () => void;
  selectRole: (roleId: InfantryRoleId) => void;
  deploy: () => void;
  resume: () => void;
  pause: () => void;
  toMenu: () => void;
  setTouchMove: (fwd: number, rgt: number, sprint: boolean) => void;
  addTouchLook: (dx: number, dy: number) => void;
  setTouchFire: (down: boolean) => void;
  setTouchAim: (active: boolean) => void;
  touchReload: () => void;
  touchSelectSlot: (slot: InfantryWeaponSlot) => void;
  touchHeal: () => void;
  refreshLang: () => void;
  applySettings: (settings: GameSettings) => void;
  dispose: () => void;
}

export interface EngineCallbacks {
  onScreen: (screen: ScreenId) => void;
  onEnd: (won: boolean, kills: number, aliveA: number, aliveB: number) => void;
  onToast: (msg: string) => void;
}

export function mountSignalZero(mount: HTMLElement, cb: EngineCallbacks): SignalZeroEngine {
  const isSoftwareGl = (() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  })();

  const renderer = new THREE.WebGLRenderer({ antialias: !isSoftwareGl, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  mount.innerHTML = '';
  mount.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.3, 1800);
  scene.add(camera);
  const world = createTrenchesWorld(scene);
  scene.background = new THREE.Color(world.background);
  scene.fog = new THREE.Fog(world.fogColor, world.fogNear, world.fogFar);
  world.createEnvironment(renderer);

  const barracksShowcase = createBarracksShowcase(renderer, isSoftwareGl);
  const tabletCutscene = createTabletCutscene(renderer, isSoftwareGl);
  const tabletFeedCam = new THREE.PerspectiveCamera(62, tabletCutscene.feedAspect, 0.2, 650);
  const infantryBattle = new InfantryBattleController(scene, world);

  let settings: GameSettings = getSettings();

  const isTouchDevice =
    typeof window !== 'undefined' &&
    (('ontouchstart' in window) || navigator.maxTouchPoints > 0 || window.matchMedia?.('(pointer: coarse)').matches);

  const applyQuality = (quality: GameSettings['graphicsQuality']) => {
    if (isSoftwareGl) {
      renderer.setPixelRatio(1);
      return;
    }
    const maxDpr = window.devicePixelRatio || 1;
    const highCap = isTouchDevice ? 1.5 : 1.75;
    if (quality === 'low') {
      renderer.setPixelRatio(Math.min(maxDpr, 0.85));
      renderer.shadowMap.enabled = false;
      renderer.shadowMap.autoUpdate = false;
    } else if (quality === 'medium') {
      renderer.setPixelRatio(Math.min(maxDpr, 1.25));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.autoUpdate = true;
    } else {
      renderer.setPixelRatio(Math.min(maxDpr, highCap));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.autoUpdate = true;
    }
    renderer.setSize(window.innerWidth, window.innerHeight);
  };

  const syncBloodLevel = () => {
    infantryBattle.setBloodLevel(isBloodAllowedByAge() ? settings.bloodLevel : 'off');
  };

  const useMobileControls = () => settings.controlMode === 'mobile';

  const applySettings = (next: GameSettings) => {
    settings = { ...next };
    AudioSys.applyVolumes({
      masterVolume: settings.masterVolume,
      musicVolume: settings.musicVolume,
      sfxVolume: settings.sfxVolume,
      engineVolume: settings.engineVolume,
    });
    AudioSys.setMusicEnabled(settings.musicEnabled);
    applyQuality(settings.graphicsQuality);
    syncBloodLevel();
    if (settings.controlMode === 'mobile' && document.pointerLockElement) {
      document.exitPointerLock();
    }
  };

  applySettings(settings);
  const unsubAgeGate = subscribeAgeGate(() => {
    syncBloodLevel();
  });
  AudioSys.setMusicMode('menu');

  let screen: ScreenId = 'menu';
  let selectedRole: InfantryRoleId = 'soldier';
  let locked = false;
  let camYaw = Math.PI;
  let camPitch = -0.04;
  let aiming = false;
  let firing = false;
  let fireQueued = false;
  let touchFwd = 0;
  let touchRgt = 0;
  let touchSprint = false;
  let touchAim = false;
  let touchFiring = false;
  let shake = 0;
  let simTime = 0;
  let lastHudAt = -1;
  let matchEnded = false;
  let tensionActive = false;
  let tabletUnitCounter = 1;
  let tabletPrevAlive = true;
  let tabletRotorTick = 0;
  let tabletStaticStamp = -1;
  let barracksDragging = false;
  let barracksYaw = 0;
  let barracksPitch = 0.08;
  let menuDragging = false;
  let menuYaw = 0.56;
  let menuPitch = 0.14;
  let menuDist = 6.6;
  let menuAutoSpinPause = 0;
  let frameId = 0;
  let lastNow = performance.now();
  const keys: Record<string, boolean> = {};
  const MENU_HERO_X = 0;
  const MENU_HERO_Z = -62;
  const menuHeroGroup = new THREE.Group();
  menuHeroGroup.name = 'menu_hero_showcase';
  const menuHeroKey = new THREE.DirectionalLight(0xfff0d4, 1.35);
  menuHeroKey.position.set(4.2, 5.8, 5.2);
  menuHeroGroup.add(menuHeroKey);
  scene.add(menuHeroGroup);
  const menuHeroGeos = createSoldierSharedGeos();
  let menuHeroPal: SoldierMaterialPalette | null = null;
  let menuHeroRig: SoldierRig | null = null;
  let menuHeroRole: InfantryRoleId | null = null;
  let menuHeroUnitId: string | null = null;

  const ensureMenuHero = () => {
    const unitId = getSelectedBarracksUnitId();
    if (menuHeroRig && menuHeroRole === selectedRole && menuHeroUnitId === unitId) return;
    if (menuHeroRig) {
      menuHeroGroup.remove(menuHeroRig.root);
      menuHeroRig = null;
    }
    if (menuHeroPal) {
      menuHeroPal.dispose();
      menuHeroPal = null;
    }
    const unit = getBarracksUnit(unitId);
    menuHeroPal = createSoldierPalette(unit.uniform);
    menuHeroRig = buildSoldierMesh(unit.uniform, menuHeroPal, menuHeroGeos, {
      pose: 'stand',
      withRifle: true,
      scale: 1.16,
      castShadow: true,
      role: selectedRole,
    });
    if (selectedRole === 'medic') {
      setSoldierWeaponSlotVisible(menuHeroRig, 'medkit');
    } else {
      setSoldierWeaponSlotVisible(menuHeroRig, 'primary');
    }
    const hy = world.heightAt(MENU_HERO_X, MENU_HERO_Z);
    menuHeroGroup.position.set(MENU_HERO_X, hy, MENU_HERO_Z);
    menuHeroKey.target.position.set(0, 1.25, 0);
    menuHeroGroup.add(menuHeroKey.target);
    menuHeroGroup.add(menuHeroRig.root);
    menuHeroRole = selectedRole;
    menuHeroUnitId = unitId;
  };
  ensureMenuHero();
  let fpVm: FirstPersonViewmodel | null = null;
  let fpVmRole: InfantryRoleId | null = null;
  let fpVmUnitId: string | null = null;
  let fpPrevSlot: InfantryWeaponSlot = 'primary';
  let fpRecoil = 0;
  let fpBobPhase = 0;
  let fpSwayX = 0;
  let fpSwayY = 0;
  let fpFlashT = 0;
  let fpKnifeT = 0;
  let fpAdsBlend = 0;
  let fpSprintBlend = 0;
  let fpFireReadyT = 0;
  const _camPos = new THREE.Vector3();
  const _aimOrigin = new THREE.Vector3();
  const _aimDir = new THREE.Vector3();
  const _muzzleWorld = new THREE.Vector3();
  const _tabletFeedPos = new THREE.Vector3();
  let lastCamFov = camera.fov;
  let lastCamNear = camera.near;
  const setCameraLens = (fov: number, near: number) => {
    if (Math.abs(fov - lastCamFov) > 0.01 || Math.abs(near - lastCamNear) > 0.001) {
      camera.fov = fov;
      camera.near = near;
      lastCamFov = fov;
      lastCamNear = near;
      camera.updateProjectionMatrix();
    }
  };
  const infCb = {
    onArtilleryIncoming: (d: number) => AudioSys.artilleryIncoming(d),
    onArtilleryBoom: (d: number) => AudioSys.artilleryBoom(d),
    onRifleShot: (d: number) => AudioSys.rifleCrack(d),
    onShake: (amt: number) => {
      shake = Math.max(shake, amt);
    },
  };
  const hudEls = {
    aliveA: document.getElementById('infHudAliveA'),
    aliveB: document.getElementById('infHudAliveB'),
    badge: document.getElementById('shRoleBadge'),
    hpVal: document.getElementById('shHpVal'),
    hpFill: document.getElementById('shHpFill'),
    ammoVal: document.getElementById('shAmmoVal'),
    killsVal: document.getElementById('shKillsVal'),
    s1: document.getElementById('shSlotPrimary'),
    s2: document.getElementById('shSlotPistol'),
    s3: document.getElementById('shSlotKnife'),
    s4: document.getElementById('shSlotMedkit'),
    crosshair: document.getElementById('fpCrosshair'),
    sniperScope: document.getElementById('infantrySniperScope'),
  };

  const setFpCrosshairVisible = (vis: boolean) => {
    (hudEls.crosshair ?? document.getElementById('fpCrosshair'))?.classList.toggle('hidden', !vis);
  };

  const ensureFpViewmodel = (role: InfantryRoleId) => {
    const unitId = getSelectedBarracksUnitId();
    if (fpVm && fpVmRole === role && fpVmUnitId === unitId) return;
    if (fpVm) {
      camera.remove(fpVm.root);
      fpVm.dispose();
      fpVm = null;
    }
    const unit = getBarracksUnit(unitId);
    fpVm = buildFirstPersonViewmodel(unit.uniform, role);
    fpVm.root.visible = false;
    fpVm.weaponAnchor.scale.setScalar(0.86);
    fpVmRole = role;
    fpVmUnitId = unitId;
    fpPrevSlot = 'primary';
    fpVm.setSlot('primary');
    camera.add(fpVm.root);
  };

  const hideTabletOverlays = () => {
    document.getElementById('tabletNoSignal')?.classList.add('hidden');
    const fadeEl = document.getElementById('tabletFade');
    if (fadeEl) {
      fadeEl.classList.add('hidden');
      fadeEl.style.opacity = '0';
    }
    camera.up.set(0, 1, 0);
    if (camera.near !== 0.3) {
      camera.near = 0.3;
      camera.updateProjectionMatrix();
    }
  };

  const renderTabletStaticFrame = (elapsedSec: number) => {
    const stamp = Math.floor(elapsedSec * 24);
    if (stamp === tabletStaticStamp) return;
    tabletStaticStamp = stamp;
    const c = document.getElementById('tabletStaticCanvas') as HTMLCanvasElement | null;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const w = c.width;
    const h = c.height;
    const img = ctx.createImageData(w, h);
    const data = img.data;
    const barY = Math.floor((elapsedSec * 140) % h);
    for (let y = 0; y < h; y++) {
      const tear = Math.abs(y - barY) < 6 ? 55 : 0;
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const n = Math.min(255, Math.floor(Math.random() * 140) + tear);
        data[idx] = n;
        data[idx + 1] = n;
        data[idx + 2] = Math.min(255, n + (tear > 0 ? 18 : 0));
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  };

  const tryLock = () => {
    if (useMobileControls()) return;
    try {
      const r = renderer.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
      if (r && r.catch) r.catch(() => {});
    } catch {
      // ignore
    }
  };

  const setScreen = (s: ScreenId) => {
    screen = s;
    cb.onScreen(s);
  };

  const openBarracks = () => {
    AudioSys.init();
    AudioSys.resume();
    AudioSys.uiClick();
    barracksShowcase.setUnit(getSelectedBarracksUnitId());
    setScreen('barracks');
  };

  const closeBarracks = () => {
    AudioSys.uiClick();
    setScreen('menu');
  };

  const openRolePicker = () => {
    AudioSys.init();
    AudioSys.resume();
    AudioSys.uiClick();
    setScreen('role');
  };

  const closeRolePicker = () => {
    AudioSys.uiClick();
    setScreen('menu');
  };

  const deploy = () => {
    AudioSys.init();
    AudioSys.resume();
    AudioSys.uiClick();
    tensionActive = false;
    AudioSys.setMusicMode('battle');
    matchEnded = false;
    aiming = false;
    firing = false;
    fireQueued = false;
    touchFwd = 0;
    touchRgt = 0;
    touchSprint = false;
    touchAim = false;
    touchFiring = false;
    camPitch = -0.04;
    const matchup = infantryBattle.start(getSelectedBarracksUnitId(), selectedRole);
    const pInit = infantryBattle.getPlayerState();
    camYaw = pInit ? Math.atan2(-Math.sin(pInit.yaw), -Math.cos(pInit.yaw)) : Math.PI;
    ensureFpViewmodel(selectedRole);
    fpRecoil = 0;
    fpFlashT = 0;
    fpKnifeT = 0;
    fpAdsBlend = 0;
    fpSprintBlend = 0;
    fpFireReadyT = 0;
    fpSwayX = 0;
    fpSwayY = 0;
    fpBobPhase = 0;
    if (fpVm) fpVm.root.visible = false;
    setFpCrosshairVisible(false);
    infantryBattle.setExternalTakeoverMode(true);
    tabletUnitCounter = 1;
    tabletPrevAlive = true;
    tabletRotorTick = 0;
    tabletCutscene.start('intro', 'UNIT-01');
    const allyEl = document.getElementById('infHudAllyName');
    const enemyEl = document.getElementById('infHudEnemyName');
    if (allyEl) allyEl.textContent = t(matchup.playerUnitNameKey);
    if (enemyEl) enemyEl.textContent = t(matchup.enemyUnitNameKey);
    document.getElementById('infantryHud')?.classList.add('hidden');
    document.getElementById('soldierHud')?.classList.add('hidden');
    document.getElementById('infantrySniperScope')?.classList.add('hidden');
    setScreen('play');
    tabletCutscene.update(0, camera, simTime);
  };

  const resume = () => {
    AudioSys.uiClick();
    setScreen('play');
    tryLock();
  };

  const toMenu = () => {
    AudioSys.uiClick();
    tensionActive = false;
    AudioSys.setMusicMode('menu');
    tabletCutscene.stop();
    hideTabletOverlays();
    infantryBattle.setExternalTakeoverMode(false);
    infantryBattle.setPlayerVisible(true);
    infantryBattle.stop();
    aiming = false;
    firing = false;
    fireQueued = false;
    touchFwd = 0;
    touchRgt = 0;
    touchSprint = false;
    touchAim = false;
    touchFiring = false;
    if (document.pointerLockElement) document.exitPointerLock();
    locked = false;
    if (fpVm) fpVm.root.visible = false;
    setFpCrosshairVisible(false);
    document.getElementById('infantryHud')?.classList.add('hidden');
    document.getElementById('soldierHud')?.classList.add('hidden');
    document.getElementById('infantrySniperScope')?.classList.add('hidden');
    setScreen('menu');
  };

  const onResize = () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  };

  const onPointerLockChange = () => {
    locked = document.pointerLockElement === renderer.domElement;
    if (useMobileControls()) return;
    const isDead = infantryBattle.isActive() && infantryBattle.getPlayerState()?.alive === false;
    if (!locked && screen === 'play' && !tabletCutscene.isActive() && !isDead && !isSoftwareGl) {
      setScreen('pause');
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.code === 'Escape') {
      if (screen === 'barracks') closeBarracks();
      else if (screen === 'role') closeRolePicker();
      else if (screen === 'pause') resume();
      else if (screen === 'play' && !tabletCutscene.isActive()) setScreen('pause');
      return;
    }
    if (screen !== 'play' || tabletCutscene.isActive()) return;
    keys[e.code] = true;
    if (e.repeat) return;
    if (e.code === 'Digit1') {
      infantryBattle.selectPlayerWeaponSlot('primary');
      lastHudAt = -1;
    } else if (e.code === 'Digit2') {
      infantryBattle.selectPlayerWeaponSlot('pistol');
      lastHudAt = -1;
    } else if (e.code === 'Digit3') {
      infantryBattle.selectPlayerWeaponSlot('knife');
      lastHudAt = -1;
    } else if (e.code === 'Digit4' || e.code === 'KeyE') {
      const n = infantryBattle.triggerPlayerHeal();
      if (n > 0) cb.onToast(t('msgInfantryHealed', { n }));
      lastHudAt = -1;
    } else if (e.code === 'KeyR') {
      infantryBattle.reloadPlayerRifle();
      lastHudAt = -1;
    }
  };

  const onKeyUp = (e: KeyboardEvent) => {
    keys[e.code] = false;
  };

  const onMouseDown = (e: MouseEvent) => {
    if (screen === 'barracks') {
      barracksDragging = true;
      return;
    }
    if (screen === 'menu') {
      if (e.button === 0) {
        menuDragging = true;
        menuAutoSpinPause = 3.0;
      }
      return;
    }
    if (screen !== 'play' || tabletCutscene.isActive()) return;
    if (!locked) {
      tryLock();
      return;
    }
    if (e.button === 0) {
      firing = true;
      fireQueued = true;
    } else if (e.button === 2) {
      aiming = true;
    }
  };

  const onMouseUp = (e: MouseEvent) => {
    barracksDragging = false;
    menuDragging = false;
    if (e.button === 0) firing = false;
    else if (e.button === 2) aiming = false;
  };

  const onMouseMove = (e: MouseEvent) => {
    if (screen === 'barracks' && barracksDragging) {
      barracksYaw -= e.movementX * 0.005;
      barracksPitch = Math.max(-0.2, Math.min(0.45, barracksPitch + e.movementY * 0.004));
      return;
    }
    if (screen === 'menu' && menuDragging) {
      menuYaw -= e.movementX * 0.0055;
      menuPitch = Math.max(0.04, Math.min(0.62, menuPitch + e.movementY * 0.004));
      menuAutoSpinPause = 3.0;
      return;
    }
    if (screen !== 'play' || !locked || tabletCutscene.isActive()) return;
    const pCur = infantryBattle.getPlayerState();
    const scoped = Boolean(aiming && pCur && pCur.alive && pCur.role === 'sniper' && pCur.activeSlot === 'primary' && pCur.fireCd <= 0 && !pCur.reloading);
    const sens = 0.0024 * settings.mouseSensitivity * (scoped ? 0.28 : aiming ? 0.58 : 1);
    const ySign = settings.invertY ? 1 : -1;
    camYaw -= e.movementX * sens;
    camPitch = Math.max(-0.68, Math.min(0.58, camPitch + e.movementY * sens * ySign));
    fpSwayX = Math.max(-0.045, Math.min(0.045, fpSwayX - e.movementX * 0.00018));
    fpSwayY = Math.max(-0.035, Math.min(0.035, fpSwayY + e.movementY * 0.00015));
  };

  const onWheel = (e: WheelEvent) => {
    if (screen !== 'menu') return;
    menuDist = Math.max(2.8, Math.min(26, menuDist + e.deltaY * 0.009));
  };

  let lastOrbitTouchX = 0;
  let lastOrbitTouchY = 0;
  let lastPinchDist = 0;
  const onCanvasTouchStart = (e: TouchEvent) => {
    if (screen !== 'menu' && screen !== 'barracks') return;
    if (e.touches.length === 1) {
      lastOrbitTouchX = e.touches[0].clientX;
      lastOrbitTouchY = e.touches[0].clientY;
      if (screen === 'menu') {
        menuDragging = true;
        menuAutoSpinPause = 3.0;
      } else {
        barracksDragging = true;
      }
    } else if (e.touches.length === 2 && screen === 'menu') {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      lastPinchDist = Math.hypot(dx, dy);
    }
  };

  const onCanvasTouchMove = (e: TouchEvent) => {
    if (screen !== 'menu' && screen !== 'barracks') return;
    if (e.touches.length === 1) {
      const tx = e.touches[0].clientX;
      const ty = e.touches[0].clientY;
      const dx = tx - lastOrbitTouchX;
      const dy = ty - lastOrbitTouchY;
      lastOrbitTouchX = tx;
      lastOrbitTouchY = ty;
      if (screen === 'barracks' && barracksDragging) {
        barracksYaw -= dx * 0.0065;
        barracksPitch = Math.max(-0.2, Math.min(0.45, barracksPitch + dy * 0.005));
      } else if (screen === 'menu' && menuDragging) {
        menuYaw -= dx * 0.007;
        menuPitch = Math.max(0.04, Math.min(0.62, menuPitch + dy * 0.005));
        menuAutoSpinPause = 3.0;
      }
    } else if (e.touches.length === 2 && screen === 'menu') {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const d = Math.hypot(dx, dy);
      if (lastPinchDist > 0) {
        menuDist = Math.max(2.8, Math.min(26, menuDist - (d - lastPinchDist) * 0.025));
      }
      lastPinchDist = d;
    }
  };

  const onCanvasTouchEnd = () => {
    menuDragging = false;
    barracksDragging = false;
    lastPinchDist = 0;
  };

  const onContextMenu = (e: MouseEvent) => e.preventDefault();

  window.addEventListener('resize', onResize);
  document.addEventListener('pointerlockchange', onPointerLockChange);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  renderer.domElement.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  window.addEventListener('mousemove', onMouseMove);
  renderer.domElement.addEventListener('wheel', onWheel, { passive: true });
  renderer.domElement.addEventListener('touchstart', onCanvasTouchStart, { passive: true });
  renderer.domElement.addEventListener('touchmove', onCanvasTouchMove, { passive: true });
  renderer.domElement.addEventListener('touchend', onCanvasTouchEnd, { passive: true });
  renderer.domElement.addEventListener('touchcancel', onCanvasTouchEnd, { passive: true });
  renderer.domElement.addEventListener('contextmenu', onContextMenu);

  const scheduleNext = () => {
    frameId = requestAnimationFrame(tick);
  };

  function tick(now: number) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) * 0.001));
    lastNow = now;
    simTime += dt;

    if (screen === 'barracks') {
      menuHeroGroup.visible = false;
      if (fpVm) fpVm.root.visible = false;
      setFpCrosshairVisible(false);
      barracksShowcase.update(dt, simTime);
      const r = 10.5;
      setCameraLens(52, 0.3);
      camera.position.set(Math.sin(barracksYaw) * r, 2.2 + barracksPitch * 4, Math.cos(barracksYaw) * r);
      camera.lookAt(0, 1.35, -1.5);
      renderer.render(barracksShowcase.scene, camera);
      scheduleNext();
      return;
    }

    if (screen === 'menu' || screen === 'role') {
      ensureMenuHero();
      menuHeroGroup.visible = true;
      if (menuHeroRig) {
        const idleAnim =
          selectedRole === 'medic'
            ? { crouch: 0.56, peek: 0, healing: 0.72, aiming: false, prone: 0 }
            : selectedRole === 'sniper'
              ? { crouch: 0, peek: 0, healing: 0, aiming: true, prone: 1 }
              : selectedRole === 'mg'
                ? { crouch: 0.24, peek: 0.42, healing: 0, aiming: true, prone: 0 }
                : { crouch: 0, peek: 0, healing: 0, aiming: true, prone: 0 };
        updateSoldierSkeleton(menuHeroRig, {
          phase: 0,
          speedNorm: 0,
          sprint: false,
          aiming: idleAnim.aiming,
          recoil: 0,
          reloading: false,
          knifeSwing: 0,
          fallT: 0,
          idleTime: simTime,
          crouch: idleAnim.crouch,
          peek: idleAnim.peek,
          healing: idleAnim.healing,
          prone: idleAnim.prone,
        });
      }
      if (fpVm) fpVm.root.visible = false;
      setFpCrosshairVisible(false);
      if (menuAutoSpinPause > 0) menuAutoSpinPause = Math.max(0, menuAutoSpinPause - dt);
      else menuYaw += dt * 0.14;
      const heroY = world.heightAt(MENU_HERO_X, MENU_HERO_Z);
      const isSniperMenu = selectedRole === 'sniper';
      const lookY = heroY + (isSniperMenu ? 0.34 : selectedRole === 'medic' ? 1.04 : 1.18);
      const effDist = isSniperMenu ? menuDist * 0.72 : menuDist;
      const effPitch = isSniperMenu ? Math.max(menuPitch, 0.22) : menuPitch;
      const horizR = Math.cos(effPitch) * effDist;
      const camX = MENU_HERO_X + Math.sin(menuYaw) * horizR;
      const camZ = MENU_HERO_Z + Math.cos(menuYaw) * horizR;
      const minY = world.heightAt(camX, camZ) + (isSniperMenu ? 0.45 : 0.65);
      const camY = Math.max(minY, lookY + Math.sin(effPitch) * effDist);
      setCameraLens(isSniperMenu ? 40 : 44, 0.3);
      camera.position.set(camX, camY, camZ);
      camera.lookAt(MENU_HERO_X, lookY, MENU_HERO_Z);
      renderer.render(scene, camera);
      scheduleNext();
      return;
    }

    menuHeroGroup.visible = false;

    if (screen === 'pause' || screen === 'end') {
      setFpCrosshairVisible(false);
      renderer.render(scene, camera);
      scheduleNext();
      return;
    }

    // Active play loop (40x40 infantry battle + helicopter tablet cutscene)
    const tabActive = tabletCutscene.isActive();
    const kbFwd = (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0) - (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0);
    const kbRgt = (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) - (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0);
    const fwd = tabActive ? 0 : Math.max(-1, Math.min(1, kbFwd + touchFwd));
    const rgt = tabActive ? 0 : Math.max(-1, Math.min(1, kbRgt + touchRgt));
    const sprint = !tabActive && Boolean(keys['ShiftLeft'] || keys['ShiftRight'] || touchSprint);
    const playerPos = infantryBattle.updatePlayer(dt, fwd, rgt, sprint, camYaw);
    if (!matchEnded) infantryBattle.update(dt, [], playerPos, infCb);

    const st = infantryBattle.getStats();
    const psNow = infantryBattle.getPlayerState();

    // Escalate to high-intensity tension soundtrack when either side drops to 5 or fewer
    if (!matchEnded && !tensionActive && st.aliveA > 0 && st.aliveB > 0 && Math.min(st.aliveA, st.aliveB) <= 5) {
      tensionActive = true;
      AudioSys.setMusicMode('tension');
    }

    // Trigger NO SIGNAL -> Helicopter Tablet -> Next Soldier on death (NO PAUSE!)
    if (!matchEnded && psNow && tabletPrevAlive && !psNow.alive && !tabletCutscene.isActive() && st.aliveB > 0 && st.aliveA > 0) {
      if (infantryBattle.hasLivingReserveAlly()) {
        tabletCutscene.start('reconnect', `UNIT-${String(tabletUnitCounter + 1).padStart(2, '0')}`);
        tabletRotorTick = 0;
        aiming = false;
        firing = false;
        fireQueued = false;
        touchAim = false;
        touchFiring = false;
        touchFwd = 0;
        touchRgt = 0;
        touchSprint = false;
        for (const k in keys) keys[k] = false;
        document.getElementById('infantryHud')?.classList.add('hidden');
        document.getElementById('soldierHud')?.classList.add('hidden');
        document.getElementById('infantrySniperScope')?.classList.add('hidden');
        AudioSys.tabletStaticBurst(1.05);
      }
    }
    if (psNow) tabletPrevAlive = psNow.alive;

    if (tabletCutscene.isActive()) {
      if (fpVm) fpVm.root.visible = false;
      setFpCrosshairVisible(false);
      setCameraLens(62, 0.3);
      infantryBattle.setPlayerVisible(true);
      const tabState = tabletCutscene.update(dt, camera, simTime);
      if (tabState.renderCabin) {
        tabletRotorTick -= dt;
        if (tabletRotorTick <= 0) {
          tabletRotorTick = 0.16;
          AudioSys.heliRotorThump();
        }
      }
      if (tabState.justSwitchedChannel) {
        AudioSys.tabletSwitchBeep();
        tabletUnitCounter++;
        tabletCutscene.setFeedLabel(`UNIT-${String(tabletUnitCounter).padStart(2, '0')}`);
        if (infantryBattle.triggerImmediateTakeover()) {
          const psSw = infantryBattle.getPlayerState();
          if (psSw) {
            camYaw = Math.atan2(-Math.sin(psSw.yaw), -Math.cos(psSw.yaw));
            camPitch = -0.04;
            tabletPrevAlive = psSw.alive;
          }
        }
      }
      const nsEl = document.getElementById('tabletNoSignal');
      if (nsEl) {
        nsEl.classList.toggle('hidden', !tabState.noSignalVisible);
        nsEl.style.opacity = String(tabState.noSignalAlpha);
        if (tabState.noSignalVisible) renderTabletStaticFrame(simTime);
      }
      const fadeEl = document.getElementById('tabletFade');
      if (fadeEl) {
        fadeEl.classList.toggle('hidden', tabState.fadeAlpha <= 0.01);
        fadeEl.style.opacity = String(tabState.fadeAlpha);
      }
      if (tabState.justFinished) {
        hideTabletOverlays();
        const psLand = infantryBattle.getPlayerState();
        if (psLand && !psLand.alive && infantryBattle.hasLivingReserveAlly()) {
          infantryBattle.triggerImmediateTakeover();
        }
        const psFinal = infantryBattle.getPlayerState();
        if (psFinal) {
          camYaw = Math.atan2(-Math.sin(psFinal.yaw), -Math.cos(psFinal.yaw));
          camPitch = -0.04;
          tabletPrevAlive = psFinal.alive;
        }
        infantryBattle.consumeTakeoverNotice();
        document.getElementById('infantryHud')?.classList.remove('hidden');
        document.getElementById('soldierHud')?.classList.remove('hidden');
        lastHudAt = -1;
        tryLock();
      } else if (tabState.renderCabin) {
        const psFeed = infantryBattle.getPlayerState();
        const fYaw = psFeed ? Math.atan2(-Math.sin(psFeed.yaw), -Math.cos(psFeed.yaw)) : camYaw;
        const fPos = psFeed ? _tabletFeedPos.set(psFeed.x, psFeed.y, psFeed.z) : playerPos;
        const fx = -Math.sin(fYaw) * Math.cos(-0.04);
        const fy = Math.sin(-0.04);
        const fz = -Math.cos(fYaw) * Math.cos(-0.04);
        const rx = Math.cos(fYaw);
        const rz = -Math.sin(fYaw);
        const pvx = fPos.x + rx * 0.72;
        const pvy = fPos.y + 1.56;
        const pvz = fPos.z + rz * 0.72;
        tabletFeedCam.aspect = tabletCutscene.feedAspect;
        tabletFeedCam.updateProjectionMatrix();
        tabletFeedCam.position.set(
          pvx - fx * 4.6,
          Math.max(world.heightAt(pvx - fx * 4.6, pvz - fz * 4.6) + 0.65, pvy - fy * 4.6),
          pvz - fz * 4.6,
        );
        tabletFeedCam.lookAt(pvx + fx * 40, pvy + fy * 40, pvz + fz * 40);
        renderer.setRenderTarget(tabletCutscene.feedTarget);
        renderer.render(scene, tabletFeedCam);
        renderer.setRenderTarget(null);
      }

      if (!matchEnded && (st.aliveB <= 0 || st.aliveA <= 0)) {
        matchEnded = true;
        tensionActive = false;
        const won = st.aliveB <= 0;
        AudioSys.musicFadeOut(0.45);
        if (won) AudioSys.victory();
        hideTabletOverlays();
        tabletCutscene.stop();
        setScreen('end');
        cb.onEnd(won, psNow?.kills ?? 0, st.aliveA, st.aliveB);
      }

      renderer.render(tabletCutscene.isSceneVisible() ? tabletCutscene.scene : scene, camera);
      scheduleNext();
      return;
    }

    // Active first-person combat camera + sniper bolt-cycle unscoping + detailed viewmodel
    camera.up.set(0, 1, 0);
    const effAiming = aiming || touchAim;
    const sniperScoped = Boolean(
      effAiming && psNow && psNow.alive && psNow.role === 'sniper' && psNow.activeSlot === 'primary' && psNow.fireCd <= 0 && !psNow.reloading,
    );
    const sniperCycling = Boolean(
      effAiming && psNow && psNow.alive && psNow.role === 'sniper' && psNow.activeSlot === 'primary' && !sniperScoped,
    );
    // Keep 3rd-person player body hidden during true FPS view
    infantryBattle.setPlayerVisible(false);
    (hudEls.sniperScope ?? document.getElementById('infantrySniperScope'))?.classList.toggle('hidden', !sniperScoped);
    setFpCrosshairVisible(Boolean(psNow?.alive && !sniperScoped && !matchEnded));

    const isMoving = (Math.abs(fwd) > 0.05 || Math.abs(rgt) > 0.05) && Boolean(psNow?.alive);
    const sprinting = sprint && fwd > 0 && isMoving && !effAiming;
    if (isMoving) fpBobPhase += dt * (sprinting ? 13.2 : 8.6);
    else fpBobPhase += dt * 1.45;
    const headBobY = isMoving ? Math.abs(Math.sin(fpBobPhase)) * (sprinting ? 0.056 : 0.026) : Math.sin(fpBobPhase) * 0.005;

    const targetFov = sniperScoped ? (psNow?.adsFov ?? 18) : sniperCycling ? 54 : effAiming ? (psNow?.adsFov ?? 44) : sprinting ? 74 : 66;
    const nextFov = camera.fov + (targetFov - camera.fov) * Math.min(1, dt * (sniperScoped ? 14 : 11));
    setCameraLens(nextFov, 0.06);

    const fwdX = -Math.sin(camYaw) * Math.cos(camPitch);
    const fwdY = Math.sin(camPitch);
    const fwdZ = -Math.cos(camYaw) * Math.cos(camPitch);
    const eyeY = psNow?.alive ? playerPos.y + 1.66 + headBobY : playerPos.y + 0.52;
    _camPos.set(playerPos.x, eyeY, playerPos.z);
    if (shake > 0.001) {
      shake = Math.max(0, shake - dt * 2.4);
      _camPos.x += (Math.random() - 0.5) * shake * 0.34;
      _camPos.y += (Math.random() - 0.5) * shake * 0.34;
    }
    camera.position.copy(_camPos);
    camera.lookAt(_camPos.x + fwdX * 40, _camPos.y + fwdY * 40, _camPos.z + fwdZ * 40);

    const heldFire = firing || touchFiring;
    fpFireReadyT = Math.max(0, fpFireReadyT - dt);
    if ((heldFire || fireQueued) && psNow?.alive && !psNow.reloading && psNow.activeSlot !== 'knife' && psNow.activeSlot !== 'medkit') {
      fpFireReadyT = 0.48;
    }

    // Update viewmodel base pose & recoil/sprint/ADS BEFORE reading muzzle world position for bullet tracers
    const sprintCarry = Boolean(sprinting && fpFireReadyT <= 0 && psNow && psNow.activeSlot !== 'knife');
    const adsTarget = Boolean(
      psNow && effAiming && !sniperCycling && !psNow.reloading && psNow.activeSlot !== 'knife' && psNow.activeSlot !== 'medkit',
    )
      ? 1
      : 0;
    fpAdsBlend += (adsTarget - fpAdsBlend) * Math.min(1, dt * 14);
    fpSprintBlend += ((sprintCarry ? 1 : 0) - fpSprintBlend) * Math.min(1, dt * 16);
    fpRecoil = Math.max(0, fpRecoil - dt * (psNow?.role === 'mg' ? 9.5 : 5.6));
    fpFlashT = Math.max(0, fpFlashT - dt);
    fpKnifeT = Math.max(0, fpKnifeT - dt);
    fpSwayX *= Math.pow(0.001, dt);
    fpSwayY *= Math.pow(0.001, dt);

    const smoothStep = (a: number, b: number, x: number) => {
      const t0 = Math.max(0, Math.min(1, (x - a) / Math.max(1e-4, b - a)));
      return t0 * t0 * (3 - 2 * t0);
    };

    const placeViewmodel = (sprintWeight: number) => {
      if (!psNow) return;
      ensureFpViewmodel(psNow.role);
      if (!fpVm) return;
      if (psNow.activeSlot !== fpPrevSlot) {
        fpPrevSlot = psNow.activeSlot;
        fpVm.setSlot(fpPrevSlot);
      }
      fpVm.root.visible = psNow.alive && !sniperScoped;
      if (!fpVm.root.visible) return;

      const bobX = isMoving ? Math.cos(fpBobPhase * 0.5) * (sprinting ? 0.022 : 0.009) * (1 - fpAdsBlend * 0.72) : Math.sin(simTime * 1.1) * 0.0015;
      const bobY = isMoving ? Math.abs(Math.sin(fpBobPhase)) * (sprinting ? 0.018 : 0.008) * (1 - fpAdsBlend * 0.75) : Math.sin(simTime * 1.85) * 0.002;

      let baseX = 0.165;
      let baseY = -0.175;
      let baseZ = -0.25;
      let adsX = 0;
      let adsY = psNow.role === 'sniper' ? -0.115 : -0.105;
      let adsZ = -0.20;
      if (psNow.activeSlot === 'pistol') {
        baseX = 0.125;
        baseY = -0.145;
        baseZ = -0.23;
        adsY = -0.095;
        adsZ = -0.19;
      } else if (psNow.activeSlot === 'knife') {
        baseX = 0.15;
        baseY = -0.14;
        baseZ = -0.24;
      } else if (psNow.activeSlot === 'medkit') {
        baseX = 0;
        baseY = -0.14;
        baseZ = -0.27;
      }

      let ax = baseX + (adsX - baseX) * fpAdsBlend + bobX + fpSwayX * (1 - fpAdsBlend * 0.65);
      let ay = baseY + (adsY - baseY) * fpAdsBlend - bobY + fpSwayY * (1 - fpAdsBlend * 0.65);
      let az = baseZ + (adsZ - baseZ) * fpAdsBlend + fpRecoil * (psNow.role === 'mg' ? 0.03 : 0.052);
      let rx = fpRecoil * (psNow.role === 'sniper' ? 0.18 : 0.09);
      let ry = fpSwayX * 1.6;
      let rz = -fpSwayX * 1.1;

      // Sprint carry pose smoothly returns to ready firing position whenever shooting!
      if (sprintWeight > 0.001 && !psNow.reloading && psNow.activeSlot !== 'knife') {
        ax -= 0.042 * sprintWeight;
        ay -= 0.032 * sprintWeight;
        rx -= 0.16 * sprintWeight;
        ry += 0.4 * sprintWeight;
        rz += 0.24 * sprintWeight;
      } else if (fpKnifeT > 0.001 && psNow.activeSlot === 'knife') {
        const p = Math.sin((1 - fpKnifeT / 0.24) * Math.PI);
        ax -= p * 0.22;
        ay += p * 0.05;
        az -= p * 0.12;
        ry += p * 0.85;
        rz += p * 0.55;
      }

      // Reset articulated reload parts & proper weapon hand grips each frame
      if (fpVm.primaryMag) {
        fpVm.primaryMag.visible = true;
        fpVm.primaryMag.position.set(0, psNow.role === 'soldier' || psNow.role === 'medic' ? 0.004 : 0, psNow.role === 'soldier' || psNow.role === 'medic' ? 0.185 : 0);
        fpVm.primaryMag.rotation.set(0, 0, 0);
      }
      if (fpVm.topCover) {
        fpVm.topCover.rotation.set(0, 0, 0);
      }
      if (fpVm.pistolMag) {
        fpVm.pistolMag.visible = true;
        fpVm.pistolMag.position.set(0, 0, 0);
        fpVm.pistolMag.rotation.set(0, 0, 0);
      }
      if (fpVm.pistolSlide) {
        fpVm.pistolSlide.position.set(0, 0, -fpRecoil * 0.042);
      }
      if (fpVm.boltHandle) {
        const defaultBoltZ = psNow.role === 'mg' ? 0.18 : psNow.role === 'sniper' ? 0.115 : 0.16;
        fpVm.boltHandle.position.z = defaultBoltZ;
        fpVm.boltHandle.rotation.z = 0;
      }
      if (psNow.activeSlot === 'primary') {
        fpVm.leftArm.position.copy(fpVm.primaryLeftPos);
        fpVm.leftArm.rotation.copy(fpVm.primaryLeftRot);
        fpVm.rightArm.position.copy(fpVm.primaryRightPos);
        fpVm.rightArm.rotation.copy(fpVm.primaryRightRot);
      } else if (psNow.activeSlot === 'pistol') {
        fpVm.leftArm.position.copy(fpVm.pistolLeftPos);
        fpVm.leftArm.rotation.copy(fpVm.pistolLeftRot);
        fpVm.rightArm.position.copy(fpVm.pistolRightPos);
        fpVm.rightArm.rotation.copy(fpVm.pistolRightRot);
      }

      // Hand-driven reload animations: weapon stays in place with subtle cant while hands remove mag, insert fresh mag & cycle bolt/cover/slide!
      if (psNow.reloading && psNow.reloadDur > 0.01) {
        const p = Math.max(0, Math.min(1, 1 - psNow.reloadT / psNow.reloadDur));
        const cant = Math.sin(Math.min(1, p * 1.15) * Math.PI);

        if (psNow.activeSlot === 'pistol') {
          // Subtle ergonomic cant only — pistol stays right in view!
          ax -= cant * 0.012;
          ay += cant * 0.014;
          rz += cant * 0.24;
          ry += cant * 0.14;

          const magOut = p < 0.56 ? smoothStep(0.08, 0.28, p) : 1 - smoothStep(0.56, 0.72, p);
          const magDrop = p < 0.44 ? smoothStep(0.18, 0.38, p) : 1 - smoothStep(0.44, 0.62, p);
          if (fpVm.pistolMag) {
            fpVm.pistolMag.position.y = -magDrop * 0.22;
            fpVm.pistolMag.position.z = -magDrop * 0.07;
            fpVm.pistolMag.visible = !(p > 0.38 && p < 0.48);
          }
          if (p < 0.62) {
            // Left hand drops underneath grip to remove & insert magazine
            fpVm.leftArm.position.set(
              fpVm.pistolLeftPos.x + magOut * 0.02,
              fpVm.pistolLeftPos.y - magOut * 0.06 - magDrop * 0.14,
              fpVm.pistolLeftPos.z + magDrop * 0.05,
            );
            fpVm.leftArm.rotation.set(0.32, -0.35, 0.28);
          } else {
            // Left hand rises over M1911 serrations and racks the slide rearward!
            const reach = p < 0.84 ? smoothStep(0.62, 0.72, p) : 1 - smoothStep(0.84, 0.98, p);
            const rack = Math.sin(smoothStep(0.72, 0.88, p) * Math.PI);
            fpVm.leftArm.position.set(
              fpVm.pistolLeftPos.x + (0.012 - fpVm.pistolLeftPos.x) * reach,
              fpVm.pistolLeftPos.y + (0.068 - fpVm.pistolLeftPos.y) * reach,
              fpVm.pistolLeftPos.z + (-0.15 - fpVm.pistolLeftPos.z) * reach + rack * 0.055,
            );
            fpVm.leftArm.rotation.set(-0.2 + reach * 0.38, -0.55, 0.45);
            if (fpVm.pistolSlide) {
              fpVm.pistolSlide.position.z = -rack * 0.052;
            }
          }
        } else if (psNow.activeSlot === 'primary' && psNow.role === 'mg') {
          // MG 42: left hand pops top cover -> removes drum -> loads fresh drum -> closes cover -> right hand racks charging handle
          rz += cant * 0.16;
          ay += cant * 0.01;
          const coverOpen =
            p < 0.22 ? smoothStep(0.02, 0.18, p) : p < 0.68 ? 1 : 1 - smoothStep(0.68, 0.82, p);
          if (fpVm.topCover) {
            fpVm.topCover.rotation.x = -coverOpen * 0.95;
          }
          const drumDrop = p < 0.44 ? smoothStep(0.22, 0.38, p) : 1 - smoothStep(0.44, 0.64, p);
          if (fpVm.primaryMag) {
            fpVm.primaryMag.position.x = drumDrop * 0.09;
            fpVm.primaryMag.position.y = -drumDrop * 0.22;
            fpVm.primaryMag.rotation.z = drumDrop * 0.28;
            fpVm.primaryMag.visible = !(p > 0.39 && p < 0.49);
          }
          if (p < 0.22) {
            const w = smoothStep(0.0, 0.18, p);
            fpVm.leftArm.position.set(
              fpVm.primaryLeftPos.x + (-0.01 - fpVm.primaryLeftPos.x) * w,
              fpVm.primaryLeftPos.y + (0.11 - fpVm.primaryLeftPos.y) * w,
              fpVm.primaryLeftPos.z + (-0.22 - fpVm.primaryLeftPos.z) * w,
            );
          } else if (p < 0.66) {
            fpVm.leftArm.position.set(-0.088 - drumDrop * 0.09, 0.02 - drumDrop * 0.2, -0.27);
            fpVm.leftArm.rotation.set(0.32, -0.45, 0.35);
          } else if (p < 0.82) {
            const w = 1 - smoothStep(0.66, 0.82, p);
            fpVm.leftArm.position.set(
              fpVm.primaryLeftPos.x + (-0.015 - fpVm.primaryLeftPos.x) * w,
              fpVm.primaryLeftPos.y + (0.105 - fpVm.primaryLeftPos.y) * w,
              fpVm.primaryLeftPos.z + (-0.21 - fpVm.primaryLeftPos.z) * w,
            );
          } else if (p < 0.95) {
            const rack = Math.sin(smoothStep(0.82, 0.94, p) * Math.PI);
            fpVm.rightArm.position.set(
              fpVm.primaryRightPos.x + 0.045 * rack,
              fpVm.primaryRightPos.y + 0.08 * rack,
              fpVm.primaryRightPos.z + (-0.17 - fpVm.primaryRightPos.z) * rack + rack * 0.055,
            );
            if (fpVm.boltHandle) {
              fpVm.boltHandle.position.z = 0.18 - rack * 0.068;
            }
          }
        } else if (psNow.activeSlot === 'primary' && psNow.role === 'sniper') {
          // AWP: left hand drops box mag -> inserts fresh box mag -> right hand lifts/pulls/pushes/locks tactical bolt handle
          rz += cant * 0.18;
          ay += cant * 0.01;
          const magDrop = p < 0.42 ? smoothStep(0.18, 0.38, p) : 1 - smoothStep(0.42, 0.62, p);
          if (fpVm.primaryMag) {
            fpVm.primaryMag.position.y = -magDrop * 0.22;
            fpVm.primaryMag.visible = !(p > 0.38 && p < 0.46);
          }
          if (p < 0.64) {
            const toMag = p < 0.52 ? smoothStep(0.0, 0.18, p) : 1 - smoothStep(0.52, 0.64, p);
            fpVm.leftArm.position.set(
              fpVm.primaryLeftPos.x + (0.0 - fpVm.primaryLeftPos.x) * toMag,
              fpVm.primaryLeftPos.y + (-0.06 - fpVm.primaryLeftPos.y) * toMag - magDrop * 0.16,
              fpVm.primaryLeftPos.z + (-0.175 - fpVm.primaryLeftPos.z) * toMag,
            );
          } else {
            const boltW = Math.sin(smoothStep(0.64, 0.92, p) * Math.PI);
            const pull = Math.sin(smoothStep(0.7, 0.86, p) * Math.PI);
            fpVm.rightArm.position.set(
              fpVm.primaryRightPos.x + 0.058 * boltW,
              fpVm.primaryRightPos.y + (0.052 - fpVm.primaryRightPos.y) * boltW + boltW * 0.028,
              fpVm.primaryRightPos.z + (-0.115 - fpVm.primaryRightPos.z) * boltW + pull * 0.065,
            );
            fpVm.rightArm.rotation.set(0.18 - boltW * 0.22, 0.26, -0.14 - boltW * 0.25);
            if (fpVm.boltHandle) {
              fpVm.boltHandle.rotation.z = -boltW * 0.9;
              fpVm.boltHandle.position.z = 0.115 - pull * 0.065;
            }
          }
        } else if (psNow.activeSlot === 'primary') {
          // AK-47: left hand rocks banana mag out -> inserts fresh banana mag -> right hand racks charging handle rearward!
          rz += cant * 0.22;
          ry += cant * 0.08;
          const magDrop = p < 0.42 ? smoothStep(0.18, 0.38, p) : 1 - smoothStep(0.42, 0.62, p);
          if (fpVm.primaryMag) {
            fpVm.primaryMag.position.y = 0.004 - magDrop * 0.24;
            fpVm.primaryMag.position.z = 0.185 + magDrop * 0.055;
            fpVm.primaryMag.rotation.x = magDrop * 0.38;
            fpVm.primaryMag.visible = !(p > 0.38 && p < 0.48);
          }
          if (p < 0.66) {
            const toMag = p < 0.54 ? smoothStep(0.0, 0.18, p) : 1 - smoothStep(0.54, 0.66, p);
            fpVm.leftArm.position.set(
              fpVm.primaryLeftPos.x + (0.0 - fpVm.primaryLeftPos.x) * toMag,
              fpVm.primaryLeftPos.y + (-0.065 - fpVm.primaryLeftPos.y) * toMag - magDrop * 0.18,
              fpVm.primaryLeftPos.z + (-0.19 - fpVm.primaryLeftPos.z) * toMag - magDrop * 0.045,
            );
            fpVm.leftArm.rotation.set(0.28 + magDrop * 0.14, -0.46, 0.3);
          } else {
            const rackW = Math.sin(smoothStep(0.66, 0.9, p) * Math.PI);
            const pull = Math.sin(smoothStep(0.72, 0.86, p) * Math.PI);
            fpVm.rightArm.position.set(
              fpVm.primaryRightPos.x + 0.05 * rackW,
              fpVm.primaryRightPos.y + (0.05 - fpVm.primaryRightPos.y) * rackW,
              fpVm.primaryRightPos.z + (-0.16 - fpVm.primaryRightPos.z) * rackW + pull * 0.072,
            );
            fpVm.rightArm.rotation.set(0.18, 0.3, -0.22 * rackW - 0.14);
            if (fpVm.boltHandle) {
              fpVm.boltHandle.position.z = 0.16 - pull * 0.072;
            }
          }
        }
      } else if (fpVm.boltHandle && psNow.activeSlot === 'primary' && psNow.role === 'sniper') {
        // Post-shot AWP bolt cycle animation
        const cycling = psNow.fireCd > 0.08;
        if (cycling) {
          const cWave = Math.sin(Math.min(1, psNow.fireCd / 1.46) * Math.PI);
          fpVm.boltHandle.rotation.z = -cWave * 0.9;
          fpVm.boltHandle.position.z = 0.115 - cWave * 0.06;
          fpVm.rightArm.position.set(
            fpVm.primaryRightPos.x + 0.05 * cWave,
            fpVm.primaryRightPos.y + 0.08 * cWave,
            fpVm.primaryRightPos.z + (-0.11 - fpVm.primaryRightPos.z) * cWave + cWave * 0.05,
          );
        }
      }

      fpVm.weaponAnchor.position.set(ax, ay, az);
      fpVm.weaponAnchor.rotation.set(rx, ry, rz);

      fpVm.muzzleFlash.visible = fpFlashT > 0;
      if (fpVm.muzzleFlash.visible) {
        fpVm.muzzleFlash.rotation.z = simTime * 42;
      }
    };

    if ((fireQueued || heldFire) && !matchEnded) {
      const isPistol = psNow?.activeSlot === 'pistol';
      // Pistol is strictly semi-automatic (one shot per click/tap)
      const shouldFire = isPistol ? fireQueued : fireQueued || heldFire;
      fireQueued = false;
      if (shouldFire) {
        // Temporarily snap weapon to non-sprint ready pose when computing muzzle world coordinates
        placeViewmodel(0);
        camera.updateMatrixWorld(true);
        let visualMuzzle: THREE.Vector3 | undefined;
        if (fpVm && fpVm.root.visible && psNow && psNow.activeSlot !== 'knife' && psNow.activeSlot !== 'medkit') {
          fpVm.muzzleFlash.getWorldPosition(_muzzleWorld);
          visualMuzzle = _muzzleWorld;
        }
        _aimOrigin.copy(camera.position);
        _aimDir.set(fwdX, fwdY, fwdZ);
        const res = infantryBattle.firePlayerRifle(_aimOrigin, _aimDir, infCb, visualMuzzle);
        if (res.fired) {
          lastHudAt = -1;
          fpFireReadyT = 0.5;
          if (psNow?.activeSlot === 'knife') {
            fpKnifeT = 0.24;
          } else if (psNow?.activeSlot !== 'medkit') {
            fpRecoil = 1.0;
            fpFlashT = 0.045;
            shake = Math.max(shake, psNow?.role === 'sniper' ? 0.16 : psNow?.role === 'mg' ? 0.05 : 0.075);
          }
        }
      }
    }

    // Final viewmodel update for this frame (using current sprint blend after firing)
    placeViewmodel(fpSprintBlend);

    if (simTime - lastHudAt >= 0.08 && psNow) {
      lastHudAt = simTime;
      const aEl = hudEls.aliveA ?? (hudEls.aliveA = document.getElementById('infHudAliveA'));
      const bEl = hudEls.aliveB ?? (hudEls.aliveB = document.getElementById('infHudAliveB'));
      if (aEl) aEl.textContent = String(st.aliveA);
      if (bEl) bEl.textContent = String(st.aliveB);
      const roleSpec = getInfantryRole(psNow.role);
      const badge = hudEls.badge ?? (hudEls.badge = document.getElementById('shRoleBadge'));
      const hpVal = hudEls.hpVal ?? (hudEls.hpVal = document.getElementById('shHpVal'));
      const hpFill = hudEls.hpFill ?? (hudEls.hpFill = document.getElementById('shHpFill'));
      const ammoVal = hudEls.ammoVal ?? (hudEls.ammoVal = document.getElementById('shAmmoVal'));
      const killsVal = hudEls.killsVal ?? (hudEls.killsVal = document.getElementById('shKillsVal'));
      if (badge) badge.textContent = t(roleSpec.shortKey);
      if (hpVal) hpVal.textContent = psNow.alive ? String(Math.ceil(psNow.hp)) : '0';
      if (hpFill) hpFill.style.width = `${Math.max(0, Math.min(100, (psNow.hp / psNow.maxHp) * 100))}%`;
      if (ammoVal) {
        if (psNow.activeSlot === 'knife') ammoVal.textContent = t('hudInfantryMelee');
        else if (psNow.activeSlot === 'medkit') ammoVal.textContent = psNow.healCd > 0 ? `${Math.ceil(psNow.healCd)}s` : t('hudInfantryReady');
        else ammoVal.textContent = psNow.reloading ? t('hudInfantryReloading') : `${psNow.ammo} / ${psNow.maxAmmo}`;
      }
      if (killsVal) killsVal.textContent = String(psNow.kills);
      const s1 = hudEls.s1 ?? (hudEls.s1 = document.getElementById('shSlotPrimary'));
      const s2 = hudEls.s2 ?? (hudEls.s2 = document.getElementById('shSlotPistol'));
      const s3 = hudEls.s3 ?? (hudEls.s3 = document.getElementById('shSlotKnife'));
      const s4 = hudEls.s4 ?? (hudEls.s4 = document.getElementById('shSlotMedkit'));
      if (s1) { s1.textContent = `1 ${t(roleSpec.primaryNameKey)}`; s1.classList.toggle('active', psNow.activeSlot === 'primary'); }
      if (s2) { s2.textContent = `2 ${t('weaponPistol')}`; s2.classList.toggle('active', psNow.activeSlot === 'pistol'); }
      if (s3) { s3.textContent = `3 ${t('weaponKnife')}`; s3.classList.toggle('active', psNow.activeSlot === 'knife'); }
      if (s4) {
        s4.classList.toggle('hidden', !roleSpec.hasMedkit);
        s4.textContent = psNow.healCd > 0 ? `E ${Math.ceil(psNow.healCd)}s` : `E ${t('weaponMedkit')}`;
        s4.classList.toggle('active', psNow.activeSlot === 'medkit');
      }
    }

    if (!matchEnded && (st.aliveB <= 0 || st.aliveA <= 0)) {
      matchEnded = true;
      tensionActive = false;
      const won = st.aliveB <= 0;
      AudioSys.musicFadeOut(0.45);
      if (won) AudioSys.victory();
      if (fpVm) fpVm.root.visible = false;
      setFpCrosshairVisible(false);
      setScreen('end');
      if (document.pointerLockElement) document.exitPointerLock();
      cb.onEnd(won, psNow?.kills ?? 0, st.aliveA, st.aliveB);
    }

    renderer.render(scene, camera);
    scheduleNext();
  }

  scheduleNext();

  return {
    isTouchDevice,
    openBarracks,
    closeBarracks,
    selectUnit: (id) => {
      setSelectedBarracksUnitId(id);
      barracksShowcase.setUnit(id);
      ensureMenuHero();
    },
    openRolePicker,
    closeRolePicker,
    selectRole: (r) => {
      selectedRole = r;
      ensureMenuHero();
    },
    deploy,
    resume,
    pause: () => {
      if (screen !== 'play' || tabletCutscene.isActive()) return;
      touchFiring = false;
      touchFwd = 0;
      touchRgt = 0;
      touchSprint = false;
      firing = false;
      if (document.pointerLockElement) document.exitPointerLock();
      setScreen('pause');
    },
    toMenu,
    setTouchMove: (fwd, rgt, sprint) => {
      touchFwd = fwd;
      touchRgt = rgt;
      touchSprint = sprint;
    },
    addTouchLook: (dx, dy) => {
      if (screen !== 'play' || tabletCutscene.isActive()) return;
      const pCur = infantryBattle.getPlayerState();
      const effAim = aiming || touchAim;
      const scoped = Boolean(effAim && pCur && pCur.alive && pCur.role === 'sniper' && pCur.activeSlot === 'primary' && pCur.fireCd <= 0 && !pCur.reloading);
      const sens = 0.0044 * settings.mouseSensitivity * (scoped ? 0.34 : effAim ? 0.62 : 1);
      const ySign = settings.invertY ? 1 : -1;
      camYaw -= dx * sens;
      camPitch = Math.max(-0.68, Math.min(0.58, camPitch + dy * sens * ySign));
      fpSwayX = Math.max(-0.045, Math.min(0.045, fpSwayX - dx * 0.00024));
      fpSwayY = Math.max(-0.035, Math.min(0.035, fpSwayY + dy * 0.0002));
    },
    setTouchFire: (down) => {
      if (screen !== 'play' || tabletCutscene.isActive()) {
        touchFiring = false;
        return;
      }
      if (down && !touchFiring) fireQueued = true;
      touchFiring = down;
    },
    setTouchAim: (active) => {
      touchAim = active;
    },
    touchReload: () => {
      if (screen !== 'play' || tabletCutscene.isActive()) return;
      infantryBattle.reloadPlayerRifle();
      lastHudAt = -1;
    },
    touchSelectSlot: (slot) => {
      if (screen !== 'play' || tabletCutscene.isActive()) return;
      infantryBattle.selectPlayerWeaponSlot(slot);
      lastHudAt = -1;
    },
    touchHeal: () => {
      if (screen !== 'play' || tabletCutscene.isActive()) return;
      const n = infantryBattle.triggerPlayerHeal();
      if (n > 0) cb.onToast(t('msgInfantryHealed', { n }));
      lastHudAt = -1;
    },
    refreshLang: () => {},
    applySettings,
    dispose: () => {
      cancelAnimationFrame(frameId);
      unsubAgeGate();
      AudioSys.musicFadeOut(0.2);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      renderer.domElement.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('mousemove', onMouseMove);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('touchstart', onCanvasTouchStart);
      renderer.domElement.removeEventListener('touchmove', onCanvasTouchMove);
      renderer.domElement.removeEventListener('touchend', onCanvasTouchEnd);
      renderer.domElement.removeEventListener('touchcancel', onCanvasTouchEnd);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      if (fpVm) {
        camera.remove(fpVm.root);
        fpVm.dispose();
        fpVm = null;
      }
      if (menuHeroRig) {
        menuHeroGroup.remove(menuHeroRig.root);
        menuHeroRig = null;
      }
      if (menuHeroPal) {
        menuHeroPal.dispose();
        menuHeroPal = null;
      }
      menuHeroGeos.dispose();
      scene.remove(menuHeroGroup);
      tabletCutscene.dispose();
      barracksShowcase.dispose();
      infantryBattle.dispose();
      world.dispose();
      renderer.dispose();
    },
  };
}
