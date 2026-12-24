import * as THREE from 'three';
import { createTrenchesWorld } from './trenches';
import { createBarracksShowcase } from './barracksStage';
import { createTabletCutscene } from './tabletCutscene';
import { InfantryBattleController } from './infantryBattle';
import {
  getBarracksUnits,
  getInfantryRole,
  getInfantryRoles,
  getSelectedBarracksUnitId,
  setSelectedBarracksUnitId,
  resolveHistoricalEnemyUnit,
  type InfantryRoleId,
} from './infantry';
import { AudioSys } from './audio';
import { getSettings, type GameSettings } from './settings';
import { t } from './i18n';

export type ScreenId = 'menu' | 'barracks' | 'role' | 'play' | 'pause' | 'end';

export interface SignalZeroEngine {
  openBarracks: () => void;
  closeBarracks: () => void;
  selectUnit: (unitId: string) => void;
  openRolePicker: () => void;
  closeRolePicker: () => void;
  selectRole: (roleId: InfantryRoleId) => void;
  deploy: () => void;
  resume: () => void;
  toMenu: () => void;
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
  const world = createTrenchesWorld(scene);
  scene.background = new THREE.Color(world.background);
  scene.fog = new THREE.Fog(world.fogColor, world.fogNear, world.fogFar);
  world.createEnvironment(renderer);

  const barracksShowcase = createBarracksShowcase(renderer, isSoftwareGl);
  const tabletCutscene = createTabletCutscene(renderer, isSoftwareGl);
  const tabletFeedCam = new THREE.PerspectiveCamera(62, tabletCutscene.feedAspect, 0.2, 650);
  const infantryBattle = new InfantryBattleController(scene, world);

  let settings: GameSettings = getSettings();

  const applyQuality = (quality: GameSettings['graphicsQuality']) => {
    if (isSoftwareGl) {
      renderer.setPixelRatio(1);
      return;
    }
    const maxDpr = window.devicePixelRatio || 1;
    if (quality === 'low') {
      renderer.setPixelRatio(Math.min(maxDpr, 0.85));
      renderer.shadowMap.enabled = false;
    } else if (quality === 'medium') {
      renderer.setPixelRatio(Math.min(maxDpr, 1.25));
      renderer.shadowMap.enabled = true;
    } else {
      renderer.setPixelRatio(Math.min(maxDpr, 2));
      renderer.shadowMap.enabled = true;
    }
    renderer.setSize(window.innerWidth, window.innerHeight);
  };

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
  };

  applySettings(settings);
  AudioSys.setMusicMode('menu');

  let screen: ScreenId = 'menu';
  let selectedRole: InfantryRoleId = 'soldier';
  let locked = false;
  let camYaw = Math.PI;
  let camPitch = -0.04;
  let aiming = false;
  let firing = false;
  let fireQueued = false;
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
  let menuYaw = 0.25;
  let menuPitch = 0.22;
  let menuDist = 112;
  let menuAutoSpinPause = 0;
  let frameId = 0;
  let lastNow = performance.now();
  const keys: Record<string, boolean> = {};
  const _camPos = new THREE.Vector3();
  const _aimOrigin = new THREE.Vector3();
  const _aimDir = new THREE.Vector3();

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

  const renderBarracksUi = () => {
    const list = document.getElementById('barracksUnitList');
    const activeId = getSelectedBarracksUnitId();
    if (list) {
      list.innerHTML = getBarracksUnits()
        .map(
          (u) => `
          <button type="button" class="barracks-unit-card${u.id === activeId ? ' selected' : ''}" data-unit="${u.id}">
            <strong>${t(u.nameKey)}</strong>
            <span>${t(u.countryKey)} · ${t(u.eraKey)}</span>
          </button>`,
        )
        .join('');
      list.querySelectorAll<HTMLButtonElement>('[data-unit]').forEach((btn) => {
        btn.onclick = () => {
          AudioSys.uiClick();
          const id = btn.dataset.unit!;
          setSelectedBarracksUnitId(id);
          barracksShowcase.setUnit(id);
          renderBarracksUi();
        };
      });
    }
    const unit = getBarracksUnits().find((u) => u.id === activeId) ?? getBarracksUnits()[0];
    const enemy = resolveHistoricalEnemyUnit(unit.id, 0);
    const titleEl = document.getElementById('barracksUnitTitle');
    const descEl = document.getElementById('barracksUnitDesc');
    const enemyEl = document.getElementById('barracksEnemyMatch');
    if (titleEl) titleEl.textContent = t(unit.nameKey);
    if (descEl) descEl.textContent = t(unit.descKey);
    if (enemyEl) enemyEl.textContent = t(enemy.nameKey);
  };

  const renderRoleGrid = () => {
    const grid = document.getElementById('infRoleGrid');
    if (!grid) return;
    grid.innerHTML = '';
    for (const r of getInfantryRoles()) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `inf-role-card${selectedRole === r.id ? ' selected' : ''}`;
      const gear = [t(r.primaryNameKey), t('weaponPistol'), t('weaponKnife')];
      if (r.hasMedkit) gear.push(t('weaponMedkit'));
      card.innerHTML = `
        <div class="inf-rc-head">
          <span class="inf-rc-name">${t(r.nameKey)}</span>
          <span class="inf-rc-mag">${t('infRoleStatMag')}: ${r.magSize}</span>
        </div>
        <div class="inf-rc-desc">${t(r.descKey)}</div>
        <div class="inf-rc-stats">
          <div class="inf-rc-stat"><span>${t('infRoleStatArmor')}</span><div class="inf-rc-bar"><i style="width:${r.uiArmor}%"></i></div></div>
          <div class="inf-rc-stat"><span>${t('infRoleStatSpeed')}</span><div class="inf-rc-bar"><i style="width:${r.uiSpeed}%"></i></div></div>
          <div class="inf-rc-stat"><span>${t('infRoleStatFirepower')}</span><div class="inf-rc-bar"><i style="width:${r.uiFirepower}%"></i></div></div>
        </div>
        <div class="inf-rc-gear-lbl">${t('infRoleGearLabel')}</div>
        <div class="inf-rc-gear">${gear.join(' · ')}</div>
      `;
      card.onclick = () => {
        AudioSys.uiClick();
        selectedRole = r.id;
        renderRoleGrid();
      };
      grid.appendChild(card);
    }
  };

  const openBarracks = () => {
    AudioSys.init();
    AudioSys.resume();
    AudioSys.uiClick();
    barracksShowcase.setUnit(getSelectedBarracksUnitId());
    setScreen('barracks');
    renderBarracksUi();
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
    renderRoleGrid();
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
    camPitch = -0.04;
    const matchup = infantryBattle.start(getSelectedBarracksUnitId(), selectedRole);
    const pInit = infantryBattle.getPlayerState();
    camYaw = pInit ? Math.atan2(-Math.sin(pInit.yaw), -Math.cos(pInit.yaw)) : Math.PI;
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
    if (document.pointerLockElement) document.exitPointerLock();
    locked = false;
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
      menuPitch = Math.max(0.08, Math.min(0.75, menuPitch + e.movementY * 0.004));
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
  };

  const onWheel = (e: WheelEvent) => {
    if (screen !== 'menu') return;
    menuDist = Math.max(58, Math.min(185, menuDist + e.deltaY * 0.08));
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
  renderer.domElement.addEventListener('contextmenu', onContextMenu);

  const scheduleNext = () => {
    frameId = requestAnimationFrame(tick);
  };

  function tick(now: number) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) * 0.001));
    lastNow = now;
    simTime += dt;

    if (screen === 'barracks') {
      barracksShowcase.update(dt, simTime);
      const r = 10.5;
      camera.fov = 52;
      camera.updateProjectionMatrix();
      camera.position.set(Math.sin(barracksYaw) * r, 2.2 + barracksPitch * 4, Math.cos(barracksYaw) * r);
      camera.lookAt(0, 1.35, -1.5);
      renderer.render(barracksShowcase.scene, camera);
      scheduleNext();
      return;
    }

    if (screen === 'menu' || screen === 'role') {
      if (menuAutoSpinPause > 0) menuAutoSpinPause = Math.max(0, menuAutoSpinPause - dt);
      else menuYaw += dt * 0.065;
      const horizR = Math.cos(menuPitch) * menuDist;
      const camX = Math.sin(menuYaw) * horizR;
      const camZ = Math.cos(menuYaw) * horizR;
      const minY = world.heightAt(camX, camZ) + 4.5;
      const camY = Math.max(minY, 8 + Math.sin(menuPitch) * menuDist * 0.78);
      camera.fov = 56;
      camera.updateProjectionMatrix();
      camera.position.set(camX, camY, camZ);
      camera.lookAt(0, 2.5, 0);
      renderer.render(scene, camera);
      scheduleNext();
      return;
    }

    if (screen === 'pause' || screen === 'end') {
      renderer.render(scene, camera);
      scheduleNext();
      return;
    }

    // Active play loop (40x40 infantry battle + helicopter tablet cutscene)
    const tabActive = tabletCutscene.isActive();
    const fwd = tabActive ? 0 : (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0) - (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0);
    const rgt = tabActive ? 0 : (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) - (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0);
    const sprint = !tabActive && Boolean(keys['ShiftLeft'] || keys['ShiftRight']);
    const playerPos = infantryBattle.updatePlayer(dt, fwd, rgt, sprint, camYaw);
    const infCb = {
      onArtilleryIncoming: (d: number) => AudioSys.artilleryIncoming(d),
      onArtilleryBoom: (d: number) => AudioSys.artilleryBoom(d),
      onRifleShot: (d: number) => AudioSys.rifleCrack(d),
      onShake: (amt: number) => {
        shake = Math.max(shake, amt);
      },
    };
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
        for (const k in keys) keys[k] = false;
        document.getElementById('infantryHud')?.classList.add('hidden');
        document.getElementById('soldierHud')?.classList.add('hidden');
        document.getElementById('infantrySniperScope')?.classList.add('hidden');
        AudioSys.tabletStaticBurst(1.05);
      }
    }
    if (psNow) tabletPrevAlive = psNow.alive;

    if (tabletCutscene.isActive()) {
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
        const fPos = psFeed ? new THREE.Vector3(psFeed.x, psFeed.y, psFeed.z) : playerPos;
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

    // Active combat camera + sniper bolt-cycle unscoping
    camera.up.set(0, 1, 0);
    const sniperScoped = Boolean(
      aiming && psNow && psNow.alive && psNow.role === 'sniper' && psNow.activeSlot === 'primary' && psNow.fireCd <= 0 && !psNow.reloading,
    );
    const sniperCycling = Boolean(
      aiming && psNow && psNow.alive && psNow.role === 'sniper' && psNow.activeSlot === 'primary' && !sniperScoped,
    );
    infantryBattle.setPlayerVisible(!sniperScoped);
    document.getElementById('infantrySniperScope')?.classList.toggle('hidden', !sniperScoped);
    const targetFov = sniperScoped ? (psNow?.adsFov ?? 18) : sniperCycling ? 52 : aiming ? (psNow?.adsFov ?? 42) : sprint && fwd > 0 ? 74 : 66;
    camera.fov += (targetFov - camera.fov) * Math.min(1, dt * (sniperScoped ? 14 : 11));
    camera.updateProjectionMatrix();

    const dist = sniperScoped ? -0.32 : aiming ? 2.4 : 4.6;
    const rightOff = sniperScoped ? 0.0 : aiming ? 0.85 : 0.72;
    const fwdX = -Math.sin(camYaw) * Math.cos(camPitch);
    const fwdY = Math.sin(camPitch);
    const fwdZ = -Math.cos(camYaw) * Math.cos(camPitch);
    const rightX = Math.cos(camYaw);
    const rightZ = -Math.sin(camYaw);
    const pivotX = playerPos.x + rightX * rightOff;
    const pivotY = playerPos.y + (sniperScoped ? 1.62 : 1.56);
    const pivotZ = playerPos.z + rightZ * rightOff;
    _camPos.set(
      pivotX - fwdX * dist,
      Math.max(world.heightAt(pivotX - fwdX * dist, pivotZ - fwdZ * dist) + 0.65, pivotY - fwdY * dist),
      pivotZ - fwdZ * dist,
    );
    if (shake > 0.001) {
      shake = Math.max(0, shake - dt * 2.2);
      _camPos.x += (Math.random() - 0.5) * shake * 0.45;
      _camPos.y += (Math.random() - 0.5) * shake * 0.45;
    }
    camera.position.copy(_camPos);
    camera.lookAt(pivotX + fwdX * 40, pivotY + fwdY * 40, pivotZ + fwdZ * 40);

    if ((fireQueued || firing) && !matchEnded) {
      fireQueued = false;
      _aimOrigin.copy(camera.position);
      _aimDir.set(fwdX, fwdY, fwdZ);
      const res = infantryBattle.firePlayerRifle(_aimOrigin, _aimDir, infCb);
      if (res.fired) lastHudAt = -1;
    }

    if (simTime - lastHudAt >= 0.05 && psNow) {
      lastHudAt = simTime;
      const aEl = document.getElementById('infHudAliveA');
      const bEl = document.getElementById('infHudAliveB');
      if (aEl) aEl.textContent = String(st.aliveA);
      if (bEl) bEl.textContent = String(st.aliveB);
      const roleSpec = getInfantryRole(psNow.role);
      const badge = document.getElementById('shRoleBadge');
      const hpVal = document.getElementById('shHpVal');
      const hpFill = document.getElementById('shHpFill');
      const ammoVal = document.getElementById('shAmmoVal');
      const killsVal = document.getElementById('shKillsVal');
      if (badge) badge.textContent = t(roleSpec.shortKey);
      if (hpVal) hpVal.textContent = psNow.alive ? String(Math.ceil(psNow.hp)) : '0';
      if (hpFill) hpFill.style.width = `${Math.max(0, Math.min(100, (psNow.hp / psNow.maxHp) * 100))}%`;
      if (ammoVal) {
        if (psNow.activeSlot === 'knife') ammoVal.textContent = t('hudInfantryMelee');
        else if (psNow.activeSlot === 'medkit') ammoVal.textContent = psNow.healCd > 0 ? `${Math.ceil(psNow.healCd)}s` : t('hudInfantryReady');
        else ammoVal.textContent = psNow.reloading ? t('hudInfantryReloading') : `${psNow.ammo} / ${psNow.maxAmmo}`;
      }
      if (killsVal) killsVal.textContent = String(psNow.kills);
      const s1 = document.getElementById('shSlotPrimary');
      const s2 = document.getElementById('shSlotPistol');
      const s3 = document.getElementById('shSlotKnife');
      const s4 = document.getElementById('shSlotMedkit');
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
      setScreen('end');
      if (document.pointerLockElement) document.exitPointerLock();
      cb.onEnd(won, psNow?.kills ?? 0, st.aliveA, st.aliveB);
    }

    renderer.render(scene, camera);
    scheduleNext();
  }

  scheduleNext();

  return {
    openBarracks,
    closeBarracks,
    selectUnit: (id) => {
      setSelectedBarracksUnitId(id);
      barracksShowcase.setUnit(id);
      renderBarracksUi();
    },
    openRolePicker,
    closeRolePicker,
    selectRole: (r) => {
      selectedRole = r;
      renderRoleGrid();
    },
    deploy,
    resume,
    toMenu,
    refreshLang: () => {
      if (screen === 'barracks') renderBarracksUi();
      if (screen === 'role') renderRoleGrid();
    },
    applySettings,
    dispose: () => {
      cancelAnimationFrame(frameId);
      AudioSys.musicFadeOut(0.2);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      renderer.domElement.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('mousemove', onMouseMove);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      tabletCutscene.dispose();
      barracksShowcase.dispose();
      infantryBattle.dispose();
      world.dispose();
      renderer.dispose();
    },
  };
}
