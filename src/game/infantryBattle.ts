import * as THREE from 'three';
import type { GameWorld } from './world';
import type { Tank } from './tank';
import {
  buildSoldierMesh,
  createSoldierPalette,
  createSoldierSharedGeos,
  getBarracksUnit,
  getInfantryRole,
  pickRandomInfantryRole,
  resolveHistoricalEnemyUnit,
  setSoldierWeaponSlotVisible,
  updateSoldierSkeleton,
  type InfantryRoleId,
  type InfantryWeaponSlot,
  type SoldierAnimParams,
  type SoldierMaterialPalette,
  type SoldierRig,
} from './infantry';
import type { BloodLevel } from './settings';
import { nearestTrenchCover } from './trenches';

export interface InfantryBattleCallbacks {
  onArtilleryIncoming?: (dist: number) => void;
  onArtilleryBoom?: (dist: number, x: number, y: number, z: number) => void;
  onRifleShot?: (dist: number) => void;
  onShake?: (amount: number) => void;
  onTankSplash?: (tank: Tank, dmg: number, killerTeam: 'A' | 'B' | null) => void;
}

type SoldierAiState =
  | 'advance'
  | 'seek_cover'
  | 'in_cover'
  | 'peek_fire'
  | 'seek_medic'
  | 'medic_move'
  | 'medic_heal';

interface ActiveSoldier {
  team: 'A' | 'B';
  role: InfantryRoleId;
  rig: SoldierRig;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnT: number;
  fireCd: number;
  healCd: number;
  walkPhase: number;
  strafeDir: number;
  strafeT: number;
  fallT: number;
  recoil: number;
  spawnIdx: number;
  aiState: SoldierAiState;
  stateTimer: number;
  coverX: number;
  coverZ: number;
  coverYaw: number;
  crouchAmt: number;
  peekAmt: number;
  healAnimAmt: number;
  suppressedT: number;
  medicTarget: ActiveSoldier | null;
  aiScanT: number;
  cachedEnemy: ActiveSoldier | null;
  cachedEnemyDistSq: number;
  cachedPatient: ActiveSoldier | null;
  cachedMedic: ActiveSoldier | null;
  cachedMedicDistSq: number;
}

interface BloodParticle {
  mesh: THREE.Mesh;
  baseScale: number;
  isMist: boolean;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface BloodDecal {
  mesh: THREE.Mesh;
}

interface BulletVisual {
  group: THREE.Group;
  tail: THREE.Mesh;
  tip: THREE.Mesh;
}

interface ActiveBullet {
  team: 'A' | 'B';
  fromPlayer: boolean;
  vis: BulletVisual;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  dmg: number;
  headDmg: number;
  life: number;
}

interface ImpactSpark {
  mesh: THREE.Mesh;
  baseScale: number;
  life: number;
  maxLife: number;
}

interface HealPulseFx {
  ring: THREE.Mesh;
  age: number;
  life: number;
}

interface IncomingShell {
  tx: number;
  ty: number;
  tz: number;
  sx: number;
  sy: number;
  sz: number;
  t: number;
  dur: number;
  mesh: THREE.Mesh;
  warnRing: THREE.Mesh;
  whistled: boolean;
}

interface ExplosionFx {
  flash: THREE.Mesh;
  ring: THREE.Mesh;
  smoke: THREE.Mesh;
  debris: Array<{ mesh: THREE.Mesh; vx: number; vy: number; vz: number }>;
  age: number;
  life: number;
}

export interface InfantryBattleStats {
  aliveA: number;
  aliveB: number;
  killsA: number;
  killsB: number;
  friendlyFireKills: number;
  artilleryStrikes: number;
  playerUnitNameKey: string;
  enemyUnitNameKey: string;
}

export interface InfantryPlayerSnapshot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  kills: number;
  deaths: number;
  ammo: number;
  maxAmmo: number;
  reloading: boolean;
  reloadT: number;
  reloadDur: number;
  respawnT: number;
  role: InfantryRoleId;
  activeSlot: InfantryWeaponSlot;
  pistolAmmo: number;
  pistolMaxAmmo: number;
  healCd: number;
  healMaxCd: number;
  adsFov: number;
  fireCd: number;
  switchedFromDead?: boolean;
}

const SOLDIERS_PER_SIDE = 40;
const ARTILLERY_BLAST_RADIUS = 16.5;
const PISTOL_MAX_AMMO = 12;
const PISTOL_FIRE_CD = 0.15;
const PISTOL_RELOAD_SEC = 1.15;
const KNIFE_FIRE_CD = 0.45;
const KNIFE_REACH = 3.6;
const KNIFE_DMG = 95;
const MEDKIT_COOLDOWN = 7.0;
const MEDKIT_RADIUS = 11.0;
const MEDKIT_HEAL_ALLY = 42;
const MEDKIT_HEAL_SELF = 28;

export class InfantryBattleController {
  private readonly scene: THREE.Scene;
  private world: GameWorld;
  private readonly root = new THREE.Group();
  private readonly sharedGeos = createSoldierSharedGeos();
  private palA: SoldierMaterialPalette | null = null;
  private palB: SoldierMaterialPalette | null = null;
  private soldiers: ActiveSoldier[] = [];
  private bullets: ActiveBullet[] = [];
  private bulletPool: BulletVisual[] = [];
  private sparks: ImpactSpark[] = [];
  private sparkPool: THREE.Mesh[] = [];
  private healPulses: HealPulseFx[] = [];
  private shells: IncomingShell[] = [];
  private explosions: ExplosionFx[] = [];
  private bloodDrops: BloodParticle[] = [];
  private bloodDropPool: THREE.Mesh[] = [];
  private bloodMistPool: THREE.Mesh[] = [];
  private bloodDecals: BloodDecal[] = [];
  private bloodDecalIdx = 0;
  private bloodLevel: BloodLevel = 'off';
  private animTime = 0;
  private frameCounter = 0;
  private readonly _animScratch: SoldierAnimParams = {
    phase: 0,
    speedNorm: 0,
    sprint: false,
    aiming: false,
    recoil: 0,
    reloading: false,
    knifeSwing: 0,
    fallT: 0,
    idleTime: 0,
    crouch: 0,
    peek: 0,
    healing: 0,
  };

  private active = false;
  private barrageTimer = 2.6;
  private killsA = 0;
  private killsB = 0;
  private friendlyFireKills = 0;
  private artilleryStrikes = 0;
  private playerUnitNameKey = 'infUnitUkWw2Short';
  private enemyUnitNameKey = 'infEnemyWehrmachtShort';
  private player: ActiveSoldier | null = null;
  private playerKills = 0;
  private playerDeaths = 0;
  private playerSlot: InfantryWeaponSlot = 'primary';
  private playerAmmo = 30;
  private playerMaxAmmo = 30;
  private playerPistolAmmo = PISTOL_MAX_AMMO;
  private playerFireCd = 0;
  private playerReloadT = 0;
  private playerReloadDur = 0;
  private playerKnifeAnimT = 0;

  private pendingTakeoverNotice = false;

  // Shared FX geometries & materials (pooled meshes avoid per-shot allocations & shader churn)
  private readonly tracerGeo = new THREE.BoxGeometry(0.055, 0.055, 5.2);
  private readonly bulletTipGeo = new THREE.SphereGeometry(0.075, 5, 5);
  private readonly sparkGeo = new THREE.SphereGeometry(0.24, 5, 5);
  private readonly healRingGeo = new THREE.RingGeometry(0.9, 1.45, 24);
  private readonly tracerMatA = new THREE.MeshBasicMaterial({ color: 0xffe873 });
  private readonly tracerTipMatA = new THREE.MeshBasicMaterial({ color: 0xffffff });
  private readonly tracerMatB = new THREE.MeshBasicMaterial({ color: 0xff6e38 });
  private readonly tracerTipMatB = new THREE.MeshBasicMaterial({ color: 0xffd280 });
  private readonly sparkMat = new THREE.MeshBasicMaterial({ color: 0xffd06e });
  private readonly shellGeo = new THREE.SphereGeometry(0.38, 7, 7);
  private readonly shellMat = new THREE.MeshBasicMaterial({ color: 0xff9f3a });
  private readonly warnGeo = new THREE.RingGeometry(ARTILLERY_BLAST_RADIUS - 0.9, ARTILLERY_BLAST_RADIUS, 24);
  private readonly warnMat = new THREE.MeshBasicMaterial({
    color: 0xff4526,
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  private readonly flashGeo = new THREE.SphereGeometry(3.2, 10, 8);
  private readonly ringGeo = new THREE.RingGeometry(1.5, 4.2, 20);
  private readonly smokeGeo = new THREE.SphereGeometry(2.8, 8, 7);
  private readonly dirtGeo = new THREE.DodecahedronGeometry(0.45, 0);
  private readonly dirtMat = new THREE.MeshStandardMaterial({ color: 0x4b3d2b, roughness: 0.96 });
  private readonly bloodDropGeo = new THREE.SphereGeometry(0.068, 4, 4);
  private readonly bloodMistGeo = new THREE.SphereGeometry(0.24, 6, 5);
  private readonly bloodDecalGeo = new THREE.CircleGeometry(0.42, 8);
  private readonly bloodMat = new THREE.MeshBasicMaterial({ color: 0x8f1116 });
  private readonly bloodMistMat = new THREE.MeshBasicMaterial({ color: 0x7d0f14, transparent: true, opacity: 0.45, depthWrite: false });
  private readonly bloodDecalMat = new THREE.MeshBasicMaterial({
    color: 0x5c0a0d,
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  private readonly _tmpDir = new THREE.Vector3();

  constructor(scene: THREE.Scene, world: GameWorld) {
    this.scene = scene;
    this.world = world;
    this.root.name = 'infantry_battle_root';
    this.scene.add(this.root);
    this.warnGeo.rotateX(-Math.PI / 2);
    this.ringGeo.rotateX(-Math.PI / 2);
    this.healRingGeo.rotateX(-Math.PI / 2);
    this.bloodDecalGeo.rotateX(-Math.PI / 2);
  }

  setBloodLevel(level: BloodLevel): void {
    this.bloodLevel = level;
    if (level === 'off') {
      this.clearBloodFx();
    }
  }

  private clearBloodFx(): void {
    for (const bd of this.bloodDrops) {
      bd.mesh.visible = false;
      if (bd.isMist) this.bloodMistPool.push(bd.mesh);
      else this.bloodDropPool.push(bd.mesh);
    }
    this.bloodDrops.length = 0;
    for (const dc of this.bloodDecals) {
      dc.mesh.visible = false;
    }
    this.bloodDecalIdx = 0;
  }

  private spawnBlood(x: number, y: number, z: number, intensity = 1): void {
    if (this.bloodLevel === 'off') return;
    const count = this.bloodLevel === 'low' ? 4 : this.bloodLevel === 'medium' ? 8 : 14;
    const actual = Math.max(2, Math.round(count * intensity));

    for (let i = 0; i < actual; i++) {
      if (this.bloodDrops.length >= 90) break;
      let mesh = this.bloodDropPool.pop();
      if (!mesh) {
        mesh = new THREE.Mesh(this.bloodDropGeo, this.bloodMat);
        this.root.add(mesh);
      }
      mesh.visible = true;
      mesh.position.set(x, y, z);
      const scale = 0.65 + Math.random() * (this.bloodLevel === 'high' ? 1.4 : 0.9);
      mesh.scale.setScalar(scale);
      const ang = Math.random() * Math.PI * 2;
      const spd = (1.6 + Math.random() * 4.2) * (this.bloodLevel === 'high' ? 1.2 : 1.0);
      this.bloodDrops.push({
        mesh,
        baseScale: scale,
        isMist: false,
        vx: Math.cos(ang) * spd,
        vy: 1.4 + Math.random() * 3.8,
        vz: Math.sin(ang) * spd,
        life: 0.35 + Math.random() * 0.3,
        maxLife: 0.65,
      });
    }

    if (this.bloodLevel === 'high' && this.bloodDrops.length < 90) {
      let mist = this.bloodMistPool.pop();
      if (!mist) {
        mist = new THREE.Mesh(this.bloodMistGeo, this.bloodMistMat);
        this.root.add(mist);
      }
      const mScale = 0.9 + Math.random() * 0.5;
      mist.visible = true;
      mist.position.set(x, y, z);
      mist.scale.setScalar(mScale);
      this.bloodDrops.push({
        mesh: mist,
        baseScale: mScale,
        isMist: true,
        vx: (Math.random() - 0.5) * 0.9,
        vy: 0.6 + Math.random() * 0.6,
        vz: (Math.random() - 0.5) * 0.9,
        life: 0.3,
        maxLife: 0.3,
      });
    }

    if (this.bloodLevel === 'medium' || this.bloodLevel === 'high') {
      const gy = this.world.heightAt(x, z) + 0.04;
      let decal: THREE.Mesh;
      if (this.bloodDecals.length < 40) {
        decal = new THREE.Mesh(this.bloodDecalGeo, this.bloodDecalMat);
        this.root.add(decal);
        this.bloodDecals.push({ mesh: decal });
      } else {
        decal = this.bloodDecals[this.bloodDecalIdx].mesh;
        this.bloodDecalIdx = (this.bloodDecalIdx + 1) % 40;
      }
      decal.visible = true;
      decal.position.set(x + (Math.random() - 0.5) * 0.45, gy, z + (Math.random() - 0.5) * 0.45);
      const s = (this.bloodLevel === 'high' ? 1.15 : 0.72) * (0.75 + Math.random() * 0.65);
      decal.scale.setScalar(s);
      decal.rotation.y = Math.random() * Math.PI * 2;
    }
  }

  setWorld(world: GameWorld): void {
    this.world = world;
  }

  isActive(): boolean {
    return this.active;
  }

  getStats(): InfantryBattleStats {
    let aliveA = this.player && this.player.alive ? 1 : 0;
    let aliveB = 0;
    for (const s of this.soldiers) {
      if (!s.alive) continue;
      if (s.team === 'A') aliveA++;
      else aliveB++;
    }
    return {
      aliveA,
      aliveB,
      killsA: this.killsA,
      killsB: this.killsB,
      friendlyFireKills: this.friendlyFireKills,
      artilleryStrikes: this.artilleryStrikes,
      playerUnitNameKey: this.playerUnitNameKey,
      enemyUnitNameKey: this.enemyUnitNameKey,
    };
  }

  start(
    playerUnitId: string,
    playerRoleId: InfantryRoleId = 'soldier',
  ): { playerUnitNameKey: string; enemyUnitNameKey: string } {
    this.stop();
    const playerUnit = getBarracksUnit(playerUnitId);
    const enemyUnit = resolveHistoricalEnemyUnit(playerUnit.id, Math.floor(Math.random() * 100));
    this.playerUnitNameKey = playerUnit.shortNameKey;
    this.enemyUnitNameKey = enemyUnit.shortNameKey;

    this.palA = createSoldierPalette(playerUnit.uniform);
    this.palB = createSoldierPalette(enemyUnit.uniform);

    const playerSpawnIdx = 3;
    for (let i = 0; i < SOLDIERS_PER_SIDE; i++) {
      const roleA = i === playerSpawnIdx ? playerRoleId : pickRandomInfantryRole();
      const roleB = pickRandomInfantryRole();
      this.spawnSoldier('A', i, playerUnit.uniform, this.palA, roleA);
      this.spawnSoldier('B', i, enemyUnit.uniform, this.palB, roleB);
    }

    // Take direct control of Team A soldier assigned to the player's selected role
    const pickIdx = this.soldiers.findIndex((s) => s.team === 'A' && s.spawnIdx === playerSpawnIdx);
    const chosenIdx = pickIdx >= 0 ? pickIdx : this.soldiers.findIndex((s) => s.team === 'A');
    if (chosenIdx >= 0) {
      this.player = this.soldiers.splice(chosenIdx, 1)[0];
      const rSpec = getInfantryRole(this.player.role);
      this.player.hp = rSpec.maxHp;
      this.player.maxHp = rSpec.maxHp;
      this.player.alive = true;
      this.player.respawnT = 0;
      this.player.fallT = 0;
      this.player.healCd = 0;
      this.playerSlot = 'primary';
      this.playerMaxAmmo = rSpec.magSize;
      this.playerAmmo = rSpec.magSize;
      setSoldierWeaponSlotVisible(this.player.rig, 'primary');
    } else {
      this.player = null;
    }

    this.pendingTakeoverNotice = false;
    this.playerKills = 0;
    this.playerDeaths = 0;
    this.playerPistolAmmo = PISTOL_MAX_AMMO;
    this.playerFireCd = 0;
    this.playerReloadT = 0;
    this.playerReloadDur = 0;
    this.playerKnifeAnimT = 0;

    this.killsA = 0;
    this.killsB = 0;
    this.friendlyFireKills = 0;
    this.artilleryStrikes = 0;
    this.barrageTimer = 2.8;
    this.active = true;
    return { playerUnitNameKey: this.playerUnitNameKey, enemyUnitNameKey: this.enemyUnitNameKey };
  }

  getPlayerState(): InfantryPlayerSnapshot | null {
    const p = this.player;
    if (!p) return null;
    const roleSpec = getInfantryRole(p.role);
    return {
      x: p.x,
      y: p.y,
      z: p.z,
      yaw: p.yaw,
      hp: p.hp,
      maxHp: p.maxHp,
      alive: p.alive,
      kills: this.playerKills,
      deaths: this.playerDeaths,
      ammo: this.playerSlot === 'pistol' ? this.playerPistolAmmo : this.playerAmmo,
      maxAmmo: this.playerSlot === 'pistol' ? PISTOL_MAX_AMMO : this.playerMaxAmmo,
      reloading: this.playerReloadT > 0,
      reloadT: this.playerReloadT,
      reloadDur: this.playerReloadDur,
      respawnT: p.respawnT,
      role: p.role,
      activeSlot: this.playerSlot,
      pistolAmmo: this.playerPistolAmmo,
      pistolMaxAmmo: PISTOL_MAX_AMMO,
      healCd: p.healCd,
      healMaxCd: MEDKIT_COOLDOWN,
      adsFov: this.playerSlot === 'primary' ? roleSpec.adsFov : 48,
      fireCd: this.playerFireCd,
      switchedFromDead: this.pendingTakeoverNotice,
    };
  }

  selectPlayerWeaponSlot(slot: InfantryWeaponSlot): boolean {
    const p = this.player;
    if (!this.active || !p || !p.alive) return false;
    if (slot === 'medkit' && !getInfantryRole(p.role).hasMedkit) return false;
    if (this.playerSlot === slot) return true;
    this.playerSlot = slot;
    this.playerReloadT = 0;
    this.playerReloadDur = 0;
    this.playerFireCd = 0.14;
    setSoldierWeaponSlotVisible(p.rig, slot);
    return true;
  }

  triggerPlayerHeal(): number {
    const p = this.player;
    if (!this.active || !p || !p.alive) return 0;
    if (!getInfantryRole(p.role).hasMedkit || p.healCd > 0) return 0;
    return this.performHealAt(p);
  }

  private performHealAt(medic: ActiveSoldier): number {
    medic.healCd = MEDKIT_COOLDOWN;
    let healedCount = 0;

    // Heal self (smaller portion)
    if (medic.hp < medic.maxHp) {
      medic.hp = Math.min(medic.maxHp, medic.hp + MEDKIT_HEAL_SELF);
      healedCount++;
    }

    // Heal nearby injured allies (including player if bot medic heals them!)
    const candidates = this.soldiers;
    for (let i = 0; i < candidates.length; i++) {
      const a = candidates[i];
      if (!a.alive || a.team !== medic.team || a === medic) continue;
      if (a.hp >= a.maxHp) continue;
      if (Math.hypot(a.x - medic.x, a.z - medic.z) <= MEDKIT_RADIUS) {
        a.hp = Math.min(a.maxHp, a.hp + MEDKIT_HEAL_ALLY);
        healedCount++;
      }
    }
    if (this.player && this.player.alive && this.player.team === medic.team && this.player !== medic) {
      if (this.player.hp < this.player.maxHp && Math.hypot(this.player.x - medic.x, this.player.z - medic.z) <= MEDKIT_RADIUS) {
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + MEDKIT_HEAL_ALLY);
        healedCount++;
      }
    }

    // Visual green medical pulse ring
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x5be37b,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this.healRingGeo, ringMat);
    ring.position.set(medic.x, medic.y + 0.25, medic.z);
    this.root.add(ring);
    this.healPulses.push({ ring, age: 0, life: 0.9 });
    return healedCount;
  }

  consumeTakeoverNotice(): boolean {
    if (!this.pendingTakeoverNotice) return false;
    this.pendingTakeoverNotice = false;
    return true;
  }

  private externalTakeoverMode = false;

  setExternalTakeoverMode(enabled: boolean): void {
    this.externalTakeoverMode = enabled;
  }

  setPlayerVisible(visible: boolean): void {
    if (this.player) this.player.rig.root.visible = visible;
  }

  hasLivingReserveAlly(): boolean {
    for (let i = 0; i < this.soldiers.length; i++) {
      const cand = this.soldiers[i];
      if (cand.alive && cand.team === 'A') return true;
    }
    return false;
  }

  triggerImmediateTakeover(): boolean {
    const p = this.player;
    if (!p) return false;
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < this.soldiers.length; i++) {
      const cand = this.soldiers[i];
      if (!cand.alive || cand.team !== 'A') continue;
      const d = Math.hypot(cand.x - p.x, cand.z - p.z);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) return false;
    this.soldiers.push(p);
    const nextSoldier = this.soldiers.splice(bestIdx, 1)[0];
    nextSoldier.rig.root.rotation.x = 0;
    nextSoldier.rig.joints.pelvis.rotation.set(0, 0, 0);
    nextSoldier.rig.joints.pelvis.position.y = nextSoldier.rig.baseY;
    nextSoldier.fallT = 0;
    nextSoldier.respawnT = 0;
    nextSoldier.recoil = 0;
    nextSoldier.crouchAmt = 0;
    nextSoldier.peekAmt = 0;
    nextSoldier.healAnimAmt = 0;
    nextSoldier.suppressedT = 0;
    nextSoldier.aiState = 'advance';
    nextSoldier.medicTarget = null;
    const nextRole = getInfantryRole(nextSoldier.role);
    this.player = nextSoldier;
    this.playerSlot = 'primary';
    this.playerMaxAmmo = nextRole.magSize;
    this.playerAmmo = nextRole.magSize;
    this.playerPistolAmmo = PISTOL_MAX_AMMO;
    this.playerReloadT = 0;
    this.playerReloadDur = 0;
    this.playerFireCd = 0.2;
    setSoldierWeaponSlotVisible(nextSoldier.rig, 'primary');
    this.pendingTakeoverNotice = true;
    return true;
  }

  reloadPlayerRifle(): boolean {
    if (!this.active || !this.player || !this.player.alive) return false;
    if (this.playerSlot === 'knife' || this.playerSlot === 'medkit') return false;
    if (this.playerSlot === 'pistol') {
      if (this.playerReloadT > 0 || this.playerPistolAmmo >= PISTOL_MAX_AMMO) return false;
      this.playerReloadT = PISTOL_RELOAD_SEC;
      this.playerReloadDur = PISTOL_RELOAD_SEC;
      return true;
    }
    if (this.playerReloadT > 0 || this.playerAmmo >= this.playerMaxAmmo) return false;
    const dur = getInfantryRole(this.player.role).reloadSec;
    this.playerReloadT = dur;
    this.playerReloadDur = dur;
    return true;
  }

  updatePlayer(
    dt: number,
    forwardInput: number,
    rightInput: number,
    sprint: boolean,
    camYaw: number,
  ): THREE.Vector3 {
    const p = this.player;
    if (!p) return new THREE.Vector3();

    this.animTime += dt;
    this.playerFireCd = Math.max(0, this.playerFireCd - dt);
    p.healCd = Math.max(0, p.healCd - dt);
    p.recoil = Math.max(0, p.recoil - dt * 6.5);
    if (this.playerKnifeAnimT > 0) {
      this.playerKnifeAnimT = Math.max(0, this.playerKnifeAnimT - dt);
    }

    if (this.playerReloadT > 0) {
      this.playerReloadT -= dt;
      if (this.playerReloadT <= 0) {
        this.playerReloadT = 0;
        this.playerReloadDur = 0;
        if (this.playerSlot === 'pistol') {
          this.playerPistolAmmo = PISTOL_MAX_AMMO;
        } else {
          this.playerAmmo = this.playerMaxAmmo;
        }
      }
    }

    if (!p.alive) {
      p.fallT = Math.min(1, p.fallT + dt * 2.6);
      p.rig.root.rotation.x = 0;
      updateSoldierSkeleton(p.rig, {
        phase: p.walkPhase,
        speedNorm: 0,
        sprint: false,
        aiming: false,
        recoil: 0,
        reloading: false,
        knifeSwing: 0,
        fallT: p.fallT,
        idleTime: this.animTime,
      });
      if (!this.externalTakeoverMode && p.respawnT > 0) {
        p.respawnT -= dt;
        if (p.respawnT <= 0) {
          p.respawnT = 0;
          if (this.triggerImmediateTakeover() && this.player) {
            return this.player.rig.root.position;
          }
        }
      }
      return p.rig.root.position;
    }

    // Face camera forward direction
    const fwdX = -Math.sin(camYaw);
    const fwdZ = -Math.cos(camYaw);
    const rightX = Math.cos(camYaw);
    const rightZ = -Math.sin(camYaw);
    p.yaw = Math.atan2(fwdX, fwdZ);

    const roleSpec = getInfantryRole(p.role);
    let mx = fwdX * forwardInput + rightX * rightInput;
    let mz = fwdZ * forwardInput + rightZ * rightInput;
    const len = Math.hypot(mx, mz);
    let speedNorm = 0;
    const isSprinting = sprint && forwardInput > 0 && len > 0.01;
    if (len > 0.01) {
      const speed = isSprinting ? roleSpec.sprintSpeed : roleSpec.walkSpeed;
      mx = (mx / len) * speed;
      mz = (mz / len) * speed;
      const half = Math.max(40, (this.world.size || 240) * 0.44);
      const nextX = Math.max(-half, Math.min(half, p.x + mx * dt));
      const nextZ = Math.max(-half, Math.min(half, p.z + mz * dt));
      p.x = nextX;
      p.z = nextZ;
      p.walkPhase += dt * (isSprinting ? 12.8 : 8.8) * (roleSpec.walkSpeed / 6.0);
      speedNorm = isSprinting ? 1.4 : 1.0;
    }

    updateSoldierSkeleton(p.rig, {
      phase: p.walkPhase,
      speedNorm,
      sprint: isSprinting,
      aiming: true,
      recoil: p.recoil,
      reloading: this.playerReloadT > 0,
      knifeSwing: this.playerKnifeAnimT > 0 ? this.playerKnifeAnimT / 0.24 : 0,
      fallT: 0,
      idleTime: this.animTime,
    });

    p.y = this.world.heightAt(p.x, p.z);
    p.rig.root.position.set(p.x, p.y, p.z);
    p.rig.root.rotation.y = p.yaw;
    p.rig.root.rotation.x = 0;
    return p.rig.root.position;
  }

  firePlayerRifle(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    cb: InfantryBattleCallbacks,
    visualOrigin?: THREE.Vector3,
  ): { fired: boolean; hit: boolean; kill: boolean } {
    const p = this.player;
    if (!this.active || !p || !p.alive || this.playerFireCd > 0 || this.playerReloadT > 0) {
      return { fired: false, hit: false, kill: false };
    }

    // Slot 4: Medkit (instant heal trigger)
    if (this.playerSlot === 'medkit') {
      const healed = this.triggerPlayerHeal();
      return { fired: healed > 0, hit: healed > 0, kill: false };
    }

    // Slot 3: Knife melee slash
    if (this.playerSlot === 'knife') {
      this.playerFireCd = KNIFE_FIRE_CD;
      this.playerKnifeAnimT = 0.24;
      const fx = Math.sin(p.yaw);
      const fz = Math.cos(p.yaw);
      let hitAny = false;
      let killedAny = false;
      for (const s of this.soldiers) {
        if (!s.alive || s.team === 'A') continue;
        const dx = s.x - p.x;
        const dz = s.z - p.z;
        const d = Math.hypot(dx, dz);
        if (d > KNIFE_REACH) continue;
        const dot = (dx * fx + dz * fz) / Math.max(0.01, d);
        if (dot < 0.25 && d > 1.35) continue;
        s.hp -= KNIFE_DMG;
        this.spawnSpark(s.x, s.y + 1.2, s.z, 1.35);
        this.spawnBlood(s.x, s.y + 1.2, s.z, 1.25);
        hitAny = true;
        if (s.hp <= 0) {
          this.killSoldier(s, 'A');
          this.playerKills++;
          killedAny = true;
        }
        break;
      }
      cb.onShake?.(hitAny ? 0.08 : 0.025);
      return { fired: true, hit: hitAny, kill: killedAny };
    }

    // Slot 2: Secondary Pistol
    if (this.playerSlot === 'pistol') {
      if (this.playerPistolAmmo <= 0) {
        this.reloadPlayerRifle();
        return { fired: false, hit: false, kill: false };
      }
      this.playerPistolAmmo--;
      this.playerFireCd = PISTOL_FIRE_CD;
      if (this.playerPistolAmmo <= 0) {
        this.playerReloadT = PISTOL_RELOAD_SEC;
        this.playerReloadDur = PISTOL_RELOAD_SEC;
      }
      this.spawnPlayerShot(p, origin, dir, 680, 28, 62, 0.018, visualOrigin);
      cb.onRifleShot?.(4);
      cb.onShake?.(0.022);
      return { fired: true, hit: false, kill: false };
    }

    // Slot 1: Role-specific Primary Weapon
    const roleSpec = getInfantryRole(p.role);
    if (this.playerAmmo <= 0) {
      this.reloadPlayerRifle();
      return { fired: false, hit: false, kill: false };
    }
    this.playerAmmo--;
    this.playerFireCd = roleSpec.fireCd;
    if (this.playerAmmo <= 0) {
      this.playerReloadT = roleSpec.reloadSec;
      this.playerReloadDur = roleSpec.reloadSec;
    }

    this.spawnPlayerShot(
      p,
      origin,
      dir,
      roleSpec.bulletSpeed,
      roleSpec.bulletDmg,
      roleSpec.headDmg,
      roleSpec.spreadRad,
      visualOrigin,
    );
    cb.onRifleShot?.(p.role === 'sniper' ? 0 : p.role === 'mg' ? 1 : 2);
    cb.onShake?.(p.role === 'sniper' ? 0.09 : p.role === 'mg' ? 0.042 : 0.035);
    return { fired: true, hit: false, kill: false };
  }

  private spawnPlayerShot(
    p: ActiveSoldier,
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    speed: number,
    dmg: number,
    headDmg: number,
    spreadRad: number,
    visualOrigin?: THREE.Vector3,
  ): void {
    p.recoil = 1.0;
    const dLen = Math.max(1e-5, dir.length());
    const dx = dir.x / dLen;
    const dy = dir.y / dLen;
    const dz = dir.z / dLen;

    // Pick convergence distance along center crosshair ray so bullets visibly leave the barrel muzzle yet converge accurately onto the target
    let aimDist = 85;
    for (let i = 0; i < this.soldiers.length; i++) {
      const s = this.soldiers[i];
      if (!s.alive || s.team === 'A') continue;
      const vx = s.x - origin.x;
      const vy = s.y + 1.15 - origin.y;
      const vz = s.z - origin.z;
      const proj = vx * dx + vy * dy + vz * dz;
      if (proj < 1.8 || proj > aimDist) continue;
      const px = vx - dx * proj;
      const py = vy - dy * proj;
      const pz = vz - dz * proj;
      if (px * px + py * py + pz * pz <= 1.85 * 1.85) {
        aimDist = proj;
      }
    }

    const tx = origin.x + dx * aimDist;
    const ty = origin.y + dy * aimDist;
    const tz = origin.z + dz * aimDist;

    const muzzleX = visualOrigin ? visualOrigin.x : origin.x + dx * 0.65;
    const muzzleY = visualOrigin ? visualOrigin.y : origin.y + dy * 0.65 - 0.04;
    const muzzleZ = visualOrigin ? visualOrigin.z : origin.z + dz * 0.65;

    let sdx = tx - muzzleX;
    let sdy = ty - muzzleY;
    let sdz = tz - muzzleZ;
    const sLen = Math.max(1e-5, Math.hypot(sdx, sdy, sdz));
    sdx /= sLen;
    sdy /= sLen;
    sdz /= sLen;

    const spX = (Math.random() - 0.5) * spreadRad;
    const spY = (Math.random() - 0.5) * spreadRad;
    const spZ = (Math.random() - 0.5) * spreadRad;

    this.spawnBullet(
      muzzleX,
      muzzleY,
      muzzleZ,
      (sdx + spX) * speed,
      (sdy + spY) * speed,
      (sdz + spZ) * speed,
      'A',
      true,
      dmg,
      headDmg,
    );
  }

  private getSpawnPos(team: 'A' | 'B', idx: number): { x: number; z: number; yaw: number } {
    const sa = this.world.spawnA(0);
    const sb = this.world.spawnB(0);
    const midX = (sa.x + sb.x) * 0.5;
    const midZ = (sa.z + sb.z) * 0.5;
    const ax = sb.x - sa.x;
    const az = sb.z - sa.z;
    const aLen = Math.max(1e-4, Math.hypot(ax, az));
    const fwdX = ax / aLen;
    const fwdZ = az / aLen;
    const rightX = -fwdZ;
    const rightZ = fwdX;

    const col = (idx % 10) - 4.5;
    const row = Math.floor(idx / 10);
    const lateral = col * 7.6 + (Math.random() - 0.5) * 2.6;
    // Place armies along the trenches (~148m–188m across No Man's Land)
    const depth = (team === 'A' ? -1 : 1) * (74 + row * 9.5 + Math.random() * 2.2);

    const half = Math.max(45, (this.world.size || 240) * 0.42);
    const x = Math.max(-half, Math.min(half, midX + rightX * lateral + fwdX * depth));
    const z = Math.max(-half, Math.min(half, midZ + rightZ * lateral + fwdZ * depth));
    const yaw = Math.atan2(team === 'A' ? fwdX : -fwdX, team === 'A' ? fwdZ : -fwdZ);
    return { x, z, yaw };
  }

  private spawnSoldier(
    team: 'A' | 'B',
    idx: number,
    uniform: ReturnType<typeof getBarracksUnit>['uniform'],
    pal: SoldierMaterialPalette,
    role: InfantryRoleId,
  ): void {
    const pos = this.getSpawnPos(team, idx);
    const y = this.world.heightAt(pos.x, pos.z);
    const roleSpec = getInfantryRole(role);
    const rig = buildSoldierMesh(uniform, pal, this.sharedGeos, {
      pose: 'stand',
      withRifle: true,
      scale: 1.08,
      castShadow: false,
      role,
    });
    rig.root.position.set(pos.x, y, pos.z);
    rig.root.rotation.y = pos.yaw;
    this.root.add(rig.root);
    const cover = nearestTrenchCover(pos.x, pos.z, team);
    const startInCover = role !== 'medic' && Math.random() < 0.62;
    this.soldiers.push({
      team,
      role,
      rig,
      x: pos.x,
      y,
      z: pos.z,
      yaw: pos.yaw,
      hp: roleSpec.maxHp,
      maxHp: roleSpec.maxHp,
      alive: true,
      respawnT: 0,
      fireCd: 0.7 + Math.random() * 1.4,
      healCd: 2.0 + Math.random() * 2.8,
      walkPhase: Math.random() * Math.PI * 2,
      strafeDir: Math.random() < 0.5 ? -1 : 1,
      strafeT: 1.5 + Math.random() * 2.5,
      fallT: 0,
      recoil: 0,
      spawnIdx: idx,
      aiState: startInCover ? 'seek_cover' : 'advance',
      stateTimer: 1.2 + Math.random() * 2.2,
      coverX: cover.x,
      coverZ: cover.z,
      coverYaw: cover.faceYaw,
      crouchAmt: 0,
      peekAmt: 0,
      healAnimAmt: 0,
      suppressedT: 0,
      medicTarget: null,
      aiScanT: Math.random() * 0.28,
      cachedEnemy: null,
      cachedEnemyDistSq: Infinity,
      cachedPatient: null,
      cachedMedic: null,
      cachedMedicDistSq: Infinity,
    });
  }

  private spawnBullet(
    ax: number,
    ay: number,
    az: number,
    vx: number,
    vy: number,
    vz: number,
    team: 'A' | 'B',
    fromPlayer: boolean,
    dmg: number,
    headDmg: number,
  ): void {
    let vis = this.bulletPool.pop();
    if (!vis) {
      const group = new THREE.Group();
      const tail = new THREE.Mesh(this.tracerGeo, this.tracerMatA);
      tail.position.z = -2.6;
      const tip = new THREE.Mesh(this.bulletTipGeo, this.tracerTipMatA);
      tip.position.z = 0.2;
      group.add(tail, tip);
      this.root.add(group);
      vis = { group, tail, tip };
    }
    vis.tail.material = team === 'A' ? this.tracerMatA : this.tracerMatB;
    vis.tip.material = team === 'A' ? this.tracerTipMatA : this.tracerTipMatB;
    vis.group.visible = true;
    vis.group.position.set(ax, ay, az);
    this._tmpDir.set(ax + vx, ay + vy, az + vz);
    vis.group.lookAt(this._tmpDir);
    this.bullets.push({
      team,
      fromPlayer,
      vis,
      x: ax,
      y: ay,
      z: az,
      vx,
      vy,
      vz,
      dmg,
      headDmg,
      life: 0.45,
    });
  }

  private spawnSpark(x: number, y: number, z: number, scale = 1): void {
    if (this.sparks.length >= 28) return;
    let mesh = this.sparkPool.pop();
    if (!mesh) {
      mesh = new THREE.Mesh(this.sparkGeo, this.sparkMat);
      this.root.add(mesh);
    }
    mesh.visible = true;
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(scale);
    this.sparks.push({ mesh, baseScale: scale, life: 0.11, maxLife: 0.11 });
  }

  private launchBlindBarrage(focusPos: THREE.Vector3): void {
    const shellCount = 1 + (Math.random() < 0.45 ? 1 : 0);
    const half = Math.max(45, (this.world.size || 240) * 0.4);
    for (let i = 0; i < shellCount; i++) {
      const pickSoldier =
        this.soldiers.length > 0 && Math.random() < 0.65
          ? this.soldiers[Math.floor(Math.random() * this.soldiers.length)]
          : null;
      const baseX = pickSoldier && pickSoldier.alive ? pickSoldier.x : focusPos.x;
      const baseZ = pickSoldier && pickSoldier.alive ? pickSoldier.z : focusPos.z;
      const scatterR = 14 + Math.random() * 68;
      const ang = Math.random() * Math.PI * 2;
      const tx = Math.max(-half, Math.min(half, baseX + Math.cos(ang) * scatterR));
      const tz = Math.max(-half, Math.min(half, baseZ + Math.sin(ang) * scatterR));
      const ty = this.world.heightAt(tx, tz);

      const sx = tx + (Math.random() - 0.5) * 42;
      const sy = ty + 115 + Math.random() * 35;
      const sz = tz + (Math.random() - 0.5) * 42;

      const mesh = new THREE.Mesh(this.shellGeo, this.shellMat);
      mesh.position.set(sx, sy, sz);
      this.root.add(mesh);

      const warnRing = new THREE.Mesh(this.warnGeo, this.warnMat.clone());
      warnRing.position.set(tx, ty + 0.18, tz);
      this.root.add(warnRing);

      this.shells.push({
        tx,
        ty,
        tz,
        sx,
        sy,
        sz,
        t: 0,
        dur: 1.45 + Math.random() * 0.7 + i * 0.35,
        mesh,
        warnRing,
        whistled: false,
      });
    }
  }

  private spawnExplosion(x: number, y: number, z: number): void {
    const flashMat = new THREE.MeshBasicMaterial({ color: 0xffc857, transparent: true, opacity: 0.95 });
    const flash = new THREE.Mesh(this.flashGeo, flashMat);
    flash.position.set(x, y + 1.8, z);
    this.root.add(flash);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffaa44,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this.ringGeo, ringMat);
    ring.position.set(x, y + 0.35, z);
    this.root.add(ring);

    const smokeMat = new THREE.MeshStandardMaterial({
      color: 0x2c2b29,
      roughness: 1,
      transparent: true,
      opacity: 0.85,
    });
    const smoke = new THREE.Mesh(this.smokeGeo, smokeMat);
    smoke.position.set(x, y + 2.4, z);
    this.root.add(smoke);

    const debris: ExplosionFx['debris'] = [];
    for (let i = 0; i < 10; i++) {
      const dm = new THREE.Mesh(this.dirtGeo, this.dirtMat);
      dm.position.set(x, y + 0.8, z);
      const a = (Math.PI * 2 * i) / 10 + (Math.random() - 0.5) * 0.3;
      const spd = 8 + Math.random() * 14;
      dm.scale.setScalar(0.7 + Math.random() * 1.15);
      this.root.add(dm);
      debris.push({
        mesh: dm,
        vx: Math.cos(a) * spd,
        vy: 14 + Math.random() * 15,
        vz: Math.sin(a) * spd,
      });
    }

    this.explosions.push({ flash, ring, smoke, debris, age: 0, life: 2.2 });
  }

  private detonateArtillery(
    sh: IncomingShell,
    allTanks: Tank[],
    listenerPos: THREE.Vector3,
    cb: InfantryBattleCallbacks,
  ): void {
    this.artilleryStrikes++;
    this.spawnExplosion(sh.tx, sh.ty, sh.tz);

    const distToPlayer = Math.hypot(sh.tx - listenerPos.x, sh.tz - listenerPos.z);
    cb.onArtilleryBoom?.(distToPlayer, sh.tx, sh.ty, sh.tz);
    if (distToPlayer < 120) {
      cb.onShake?.(Math.max(0.18, (1 - distToPlayer / 120) * 1.15));
    }

    // Friendly fire enabled for artillery! Armor multiplier applies per class.
    for (const s of this.soldiers) {
      if (!s.alive) continue;
      const d = Math.hypot(s.x - sh.tx, s.z - sh.tz);
      if (d <= ARTILLERY_BLAST_RADIUS * 1.8) {
        s.suppressedT = Math.max(s.suppressedT, 3.6);
      }
      if (d <= ARTILLERY_BLAST_RADIUS) {
        const mult = getInfantryRole(s.role).damageTakenMult;
        const dmg = ((1 - d / ARTILLERY_BLAST_RADIUS) * 190 + 35) * mult;
        s.hp -= dmg;
        if (s.hp <= 0) {
          this.killSoldier(s, 'artillery');
        }
      }
    }
    if (this.player && this.player.alive) {
      const pd = Math.hypot(this.player.x - sh.tx, this.player.z - sh.tz);
      if (pd <= ARTILLERY_BLAST_RADIUS) {
        const mult = getInfantryRole(this.player.role).damageTakenMult;
        const dmg = ((1 - pd / ARTILLERY_BLAST_RADIUS) * 135 + 22) * mult;
        this.player.hp = Math.max(0, this.player.hp - dmg);
        cb.onShake?.(0.95);
        if (this.player.hp <= 0) {
          this.player.alive = false;
          this.player.respawnT = 2.6;
          this.player.fallT = 0.001;
          this.playerDeaths++;
          this.killsB++;
          this.friendlyFireKills++;
        }
      }
    }

    for (const tk of allTanks) {
      if (!tk.alive) continue;
      const d = Math.hypot(tk.root.position.x - sh.tx, tk.root.position.z - sh.tz);
      if (d <= ARTILLERY_BLAST_RADIUS * 0.9) {
        const dmg = Math.round((1 - d / (ARTILLERY_BLAST_RADIUS * 0.9)) * 145 + 25);
        cb.onTankSplash?.(tk, dmg, null);
      }
    }
  }

  private killSoldier(s: ActiveSoldier, cause: 'A' | 'B' | 'artillery'): void {
    if (!s.alive) return;
    s.alive = false;
    s.hp = 0;
    s.respawnT = 0;
    s.fallT = 0.001;
    if (cause === 'artillery') {
      if (s.team === 'A') {
        this.killsB++;
        this.friendlyFireKills++;
      } else {
        this.killsA++;
      }
    } else if (cause === 'A') {
      this.killsA++;
    } else {
      this.killsB++;
    }
  }

  damageInfantryAt(x: number, z: number, radius: number, damage: number, attackerTeam: 'A' | 'B'): number {
    if (!this.active) return 0;
    let hits = 0;
    for (const s of this.soldiers) {
      if (!s.alive || s.team === attackerTeam) continue;
      const d = Math.hypot(s.x - x, s.z - z);
      if (d <= radius) {
        s.hp -= damage * getInfantryRole(s.role).damageTakenMult;
        hits++;
        if (s.hp <= 0) this.killSoldier(s, attackerTeam);
      }
    }
    return hits;
  }

  update(
    dt: number,
    allTanks: Tank[],
    listenerPos: THREE.Vector3,
    cb: InfantryBattleCallbacks,
  ): void {
    if (!this.active) return;
    this.frameCounter++;

    // 1. Periodic blind artillery barrages
    this.barrageTimer -= dt;
    if (this.barrageTimer <= 0) {
      this.barrageTimer = 4.4 + Math.random() * 2.6;
      this.launchBlindBarrage(listenerPos);
    }

    // 2. Step incoming shells
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const sh = this.shells[i];
      sh.t += dt;
      const u = Math.min(1, sh.t / sh.dur);
      const px = sh.sx + (sh.tx - sh.sx) * u;
      const pz = sh.tz + (sh.tz - sh.sz) * (u - 1);
      const py = sh.sy + (sh.ty - sh.sy) * u * u;
      sh.mesh.position.set(px, py, pz);

      const wm = sh.warnRing.material as THREE.MeshBasicMaterial;
      wm.opacity = 0.14 + u * 0.42;

      if (!sh.whistled && u >= 0.42) {
        sh.whistled = true;
        const d = Math.hypot(sh.tx - listenerPos.x, sh.tz - listenerPos.z);
        if (d < 190) cb.onArtilleryIncoming?.(d);
      }

      if (u >= 1) {
        this.root.remove(sh.mesh);
        this.root.remove(sh.warnRing);
        (sh.warnRing.material as THREE.Material).dispose();
        this.shells.splice(i, 1);
        this.detonateArtillery(sh, allTanks, listenerPos, cb);
      }
    }

    // 3. Step explosions, smoke plumes & flying dirt clods
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const ex = this.explosions[i];
      ex.age += dt;
      const u = Math.min(1, ex.age / ex.life);
      const flashScale = 1 + Math.min(1, ex.age / 0.16) * 2.8;
      ex.flash.scale.setScalar(flashScale);
      (ex.flash.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - ex.age / 0.28);
      ex.flash.visible = ex.age < 0.3;

      ex.ring.scale.setScalar(1 + u * 4.4);
      (ex.ring.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - u * 1.8) * 0.78);
      ex.ring.visible = u < 0.56;

      ex.smoke.position.y += dt * 7.2;
      ex.smoke.scale.setScalar(1 + u * 3.4);
      (ex.smoke.material as THREE.MeshStandardMaterial).opacity = Math.max(0, (1 - u) * 0.78);

      for (const d of ex.debris) {
        d.vy -= 28 * dt;
        d.mesh.position.x += d.vx * dt;
        d.mesh.position.y += d.vy * dt;
        d.mesh.position.z += d.vz * dt;
        d.mesh.rotation.x += dt * 5;
        d.mesh.rotation.z += dt * 4;
      }

      if (ex.age >= ex.life) {
        this.root.remove(ex.flash, ex.ring, ex.smoke);
        (ex.flash.material as THREE.Material).dispose();
        (ex.ring.material as THREE.Material).dispose();
        (ex.smoke.material as THREE.Material).dispose();
        for (const d of ex.debris) this.root.remove(d.mesh);
        this.explosions.splice(i, 1);
      }
    }

    // 4. Step ultra-fast flying bullets with swept segment collision (zero tunneling) & pooled tracer reuse
    const soldierCount = this.soldiers.length;
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      const ox = b.x;
      const oy = b.y;
      const oz = b.z;
      b.vy -= 1.2 * dt;
      const nx = ox + b.vx * dt;
      const ny = oy + b.vy * dt;
      const nz = oz + b.vz * dt;
      const segX = nx - ox;
      const segY = ny - oy;
      const segZ = nz - oz;
      const segLenSq = Math.max(1e-6, segX * segX + segY * segY + segZ * segZ);
      const hitRad = b.fromPlayer ? 0.85 : 0.62;
      const hitRadSq = hitRad * hitRad;

      let hit = false;
      for (let j = 0; j < soldierCount; j++) {
        const s = this.soldiers[j];
        if (!s.alive || s.team === b.team) continue;
        const projRaw = ((s.x - ox) * segX + (s.y + 1.1 - oy) * segY + (s.z - oz) * segZ) / segLenSq;
        const proj = projRaw < 0 ? 0 : projRaw > 1 ? 1 : projRaw;
        const cx = ox + segX * proj;
        const cy = oy + segY * proj;
        const cz = oz + segZ * proj;
        const dx = cx - s.x;
        const dz = cz - s.z;
        const distSqXZ = dx * dx + dz * dz;
        if (distSqXZ > 12.96) continue;
        if (cy >= s.y - 0.5 && cy <= s.y + 3.0) {
          if (s.suppressedT < 2.2) s.suppressedT = 2.2;
        }
        if (distSqXZ <= hitRadSq && cy >= s.y - 0.1) {
          const effCrouch = Math.max(0, s.crouchAmt - s.peekAmt * 0.52);
          const topY = s.y + 2.08 - effCrouch * 0.66;
          if (cy <= topY) {
            const isHead = cy >= topY - 0.54;
            const armorMult = getInfantryRole(s.role).damageTakenMult;
            s.hp -= (isHead ? b.headDmg : b.dmg) * armorMult;
            s.suppressedT = Math.max(s.suppressedT, 3.8);
            this.spawnSpark(cx, cy, cz, isHead ? 1.45 : 0.95);
            this.spawnBlood(cx, cy, cz, isHead ? 1.4 : 0.95);
            if (s.hp <= 0) {
              this.killSoldier(s, b.team);
              if (b.fromPlayer) this.playerKills++;
            }
            hit = true;
            break;
          }
        }
      }

      if (!hit && b.team === 'B' && this.player && this.player.alive) {
        const p = this.player;
        const projRaw = ((p.x - ox) * segX + (p.y + 1.1 - oy) * segY + (p.z - oz) * segZ) / segLenSq;
        const proj = projRaw < 0 ? 0 : projRaw > 1 ? 1 : projRaw;
        const cx = ox + segX * proj;
        const cy = oy + segY * proj;
        const cz = oz + segZ * proj;
        const dx = cx - p.x;
        const dz = cz - p.z;
        if (dx * dx + dz * dz <= 0.4225 && cy >= p.y - 0.1 && cy <= p.y + 2.0) {
          const armorMult = getInfantryRole(p.role).damageTakenMult;
          p.hp = Math.max(0, p.hp - b.dmg * armorMult);
          cb.onShake?.(0.28);
          this.spawnSpark(cx, cy, cz, 0.9);
          this.spawnBlood(cx, cy, cz, 0.85);
          if (p.hp <= 0) {
            p.alive = false;
            p.respawnT = 2.6;
            p.fallT = 0.001;
            this.playerDeaths++;
            this.killsB++;
          }
          hit = true;
        }
      }

      if (!hit) {
        const groundY = this.world.heightAt(nx, nz);
        if (ny <= groundY) {
          this.spawnSpark(nx, groundY + 0.12, nz, 0.8);
          hit = true;
        }
      }

      b.x = nx;
      b.y = ny;
      b.z = nz;
      b.life -= dt;
      if (hit || b.life <= 0) {
        b.vis.group.visible = false;
        this.bulletPool.push(b.vis);
        this.bullets.splice(i, 1);
      } else {
        b.vis.group.position.set(nx, ny, nz);
        this._tmpDir.set(nx + b.vx, ny + b.vy, nz + b.vz);
        b.vis.group.lookAt(this._tmpDir);
      }
    }

    // 4b. Step pooled impact sparks (scale fade avoids material cloning/disposal)
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.life -= dt;
      if (sp.life <= 0) {
        sp.mesh.visible = false;
        this.sparkPool.push(sp.mesh);
        this.sparks.splice(i, 1);
      } else {
        const u = sp.life / sp.maxLife;
        sp.mesh.scale.setScalar(sp.baseScale * (0.35 + u * 1.15));
      }
    }

    // 4c. Step Medic heal pulses
    for (let i = this.healPulses.length - 1; i >= 0; i--) {
      const hp = this.healPulses[i];
      hp.age += dt;
      const u = Math.min(1, hp.age / hp.life);
      hp.ring.scale.setScalar(1 + u * (MEDKIT_RADIUS * 0.72));
      (hp.ring.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - u) * 0.78);
      if (hp.age >= hp.life) {
        this.root.remove(hp.ring);
        (hp.ring.material as THREE.Material).dispose();
        this.healPulses.splice(i, 1);
      }
    }

    // 4d. Step pooled blood droplets (scale fade avoids material cloning/disposal)
    for (let i = this.bloodDrops.length - 1; i >= 0; i--) {
      const bd = this.bloodDrops[i];
      bd.life -= dt;
      if (bd.life <= 0) {
        bd.mesh.visible = false;
        if (bd.isMist) this.bloodMistPool.push(bd.mesh);
        else this.bloodDropPool.push(bd.mesh);
        this.bloodDrops.splice(i, 1);
      } else {
        bd.vy -= 14.5 * dt;
        bd.mesh.position.x += bd.vx * dt;
        bd.mesh.position.y += bd.vy * dt;
        bd.mesh.position.z += bd.vz * dt;
        const u = bd.life / bd.maxLife;
        bd.mesh.scale.setScalar(bd.baseScale * (0.25 + u * 0.75));
      }
    }

    // 5. Step infantry AI with throttled target scanning, squared-distance checks & skeleton LOD throttling
    const anim = this._animScratch;
    const fc = this.frameCounter;
    for (let i = 0; i < soldierCount; i++) {
      const s = this.soldiers[i];
      if (!s.alive) {
        if (s.fallT >= 1) continue; // Settled corpse — skip skeleton math completely!
        s.fallT = Math.min(1, s.fallT + dt * 2.5);
        s.rig.root.rotation.x = 0;
        if (s.rig.medkitGroup.visible) setSoldierWeaponSlotVisible(s.rig, 'primary');
        anim.phase = s.walkPhase;
        anim.speedNorm = 0;
        anim.sprint = false;
        anim.aiming = false;
        anim.recoil = 0;
        anim.reloading = false;
        anim.knifeSwing = 0;
        anim.fallT = s.fallT;
        anim.idleTime = this.animTime + i * 0.37;
        anim.crouch = 0;
        anim.peek = 0;
        anim.healing = 0;
        updateSoldierSkeleton(s.rig, anim);
        continue;
      }
      s.recoil = Math.max(0, s.recoil - dt * 5.8);
      s.suppressedT = Math.max(0, s.suppressedT - dt);
      s.healCd = Math.max(0, s.healCd - dt);
      s.stateTimer -= dt;
      s.aiScanT -= dt;

      const roleSpec = getInfantryRole(s.role);

      // Refresh nearest enemy/patient/medic periodically (staggered) or immediately if cached target died
      const needsRescan = s.aiScanT <= 0 || !s.cachedEnemy || !s.cachedEnemy.alive;
      if (needsRescan) {
        s.aiScanT = 0.22 + (i % 5) * 0.03;
        let bestCand: ActiveSoldier | null = null;
        let bestDistSq = Infinity;
        for (let j = 0; j < soldierCount; j++) {
          const o = this.soldiers[j];
          if (!o.alive || o.team === s.team) continue;
          const dx = o.x - s.x;
          const dz = o.z - s.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestCand = o;
          }
        }
        if (s.team === 'B' && this.player && this.player.alive) {
          const pdx = this.player.x - s.x;
          const pdz = this.player.z - s.z;
          const pdSq = pdx * pdx + pdz * pdz;
          if (pdSq < bestDistSq) {
            bestDistSq = pdSq;
            bestCand = this.player;
          }
        }
        s.cachedEnemy = bestCand;
        s.cachedEnemyDistSq = bestDistSq;

        if (roleSpec.hasMedkit) {
          let patient: ActiveSoldier | null = null;
          let patientScore = Infinity;
          for (let j = 0; j < soldierCount; j++) {
            const ally = this.soldiers[j];
            if (!ally.alive || ally.team !== s.team || ally === s) continue;
            if (ally.hp >= ally.maxHp * 0.78) continue;
            const dx = ally.x - s.x;
            const dz = ally.z - s.z;
            const dSq = dx * dx + dz * dz;
            if (dSq < 5184) {
              const score = Math.sqrt(dSq) * (0.4 + ally.hp / ally.maxHp);
              if (score < patientScore) {
                patientScore = score;
                patient = ally;
              }
            }
          }
          if (
            this.player &&
            this.player.alive &&
            this.player.team === s.team &&
            this.player.hp < this.player.maxHp * 0.78
          ) {
            const pdx = this.player.x - s.x;
            const pdz = this.player.z - s.z;
            const pdSq = pdx * pdx + pdz * pdz;
            if (pdSq < 3025) {
              const score = Math.sqrt(pdSq) * 0.35;
              if (score < patientScore) patient = this.player;
            }
          }
          s.cachedPatient = patient;
          s.cachedMedic = null;
        } else if (s.hp < s.maxHp * 0.62) {
          let bestMed: ActiveSoldier | null = null;
          let bestMedDistSq = 4096;
          for (let j = 0; j < soldierCount; j++) {
            const ally = this.soldiers[j];
            if (!ally.alive || ally.team !== s.team || ally === s) continue;
            if (!getInfantryRole(ally.role).hasMedkit) continue;
            const dx = ally.x - s.x;
            const dz = ally.z - s.z;
            const dSq = dx * dx + dz * dz;
            if (dSq < bestMedDistSq) {
              bestMedDistSq = dSq;
              bestMed = ally;
            }
          }
          if (
            this.player &&
            this.player.alive &&
            this.player.team === s.team &&
            getInfantryRole(this.player.role).hasMedkit
          ) {
            const pdx = this.player.x - s.x;
            const pdz = this.player.z - s.z;
            const pdSq = pdx * pdx + pdz * pdz;
            if (pdSq < bestMedDistSq) {
              bestMedDistSq = pdSq;
              bestMed = this.player;
            }
          }
          s.cachedMedic = bestMed;
          s.cachedMedicDistSq = bestMedDistSq;
          s.cachedPatient = null;
        } else {
          s.cachedMedic = null;
          s.cachedPatient = null;
        }
      }

      const best = s.cachedEnemy && s.cachedEnemy.alive ? s.cachedEnemy : null;
      const bestDist = best ? Math.hypot(best.x - s.x, best.z - s.z) : Infinity;

      // Helper to fire a shot at the target enemy (near-instant ballistic velocities!)
      const tryFireAtBest = () => {
        if (!best) return;
        s.fireCd -= dt;
        if (s.fireCd <= 0 && bestDist < roleSpec.botEngageDist) {
          s.fireCd =
            roleSpec.botFireCdMin + Math.random() * (roleSpec.botFireCdMax - roleSpec.botFireCdMin);
          s.recoil = 1.0;
          const accFactor = s.role === 'sniper' ? 0.018 : s.role === 'mg' ? 0.085 : 0.055;
          const jitter = Math.min(4.2, bestDist * accFactor);
          const aimX = best.x + (Math.random() - 0.5) * jitter;
          const aimY = best.y + (best.crouchAmt > 0.5 && best.peekAmt < 0.3 ? 0.85 : 1.18) + (Math.random() - 0.5) * 0.65;
          const aimZ = best.z + (Math.random() - 0.5) * jitter;
          const muzzleOffY = 1.4 - Math.max(0, s.crouchAmt - s.peekAmt * 0.52) * 0.36;
          const sx0 = s.x + Math.sin(s.yaw) * 0.55;
          const sy0 = s.y + muzzleOffY;
          const sz0 = s.z + Math.cos(s.yaw) * 0.55;
          const bdx = aimX - sx0;
          const bdy = aimY - sy0;
          const bdz = aimZ - sz0;
          const bLen = Math.max(1e-4, Math.hypot(bdx, bdy, bdz));
          const bSpd = s.role === 'sniper' ? 1150 : 780;
          const botDmg = best === this.player ? Math.round(roleSpec.bulletDmg * 0.28) : Math.round(roleSpec.bulletDmg * 0.62);
          const botHeadDmg = best === this.player ? Math.round(roleSpec.headDmg * 0.25) : Math.round(roleSpec.headDmg * 0.52);
          this.spawnBullet(
            sx0,
            sy0,
            sz0,
            (bdx / bLen) * bSpd,
            (bdy / bLen) * bSpd,
            (bdz / bLen) * bSpd,
            s.team,
            false,
            botDmg,
            botHeadDmg,
          );
          const pDx = s.x - listenerPos.x;
          const pDz = s.z - listenerPos.z;
          if (pDx * pDx + pDz * pDz < 18225) cb.onRifleShot?.(Math.sqrt(pDx * pDx + pDz * pDz));
        }
      };

      // Helper to move toward a world point
      let speedNorm = 0;
      let isSprinting = false;
      const moveToward = (tx: number, tz: number, mult: number) => {
        const dx = tx - s.x;
        const dz = tz - s.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.4) return 0;
        const spd = roleSpec.walkSpeed * mult;
        s.yaw = Math.atan2(dx, dz);
        s.x += (dx / d) * spd * dt;
        s.z += (dz / d) * spd * dt;
        s.y = this.world.heightAt(s.x, s.z);
        s.walkPhase += dt * (spd * 1.65);
        return d;
      };

      let crouchTarget = 0;
      let peekTarget = 0;
      let healTarget = 0;
      let aimingFlag = false;

      // ---------- A) MEDIC AI: seek wounded allies & kneel to bandage them ----------
      if (roleSpec.hasMedkit) {
        const patient = s.cachedPatient && s.cachedPatient.alive && s.cachedPatient.hp < s.cachedPatient.maxHp * 0.96
          ? s.cachedPatient
          : null;

        if (s.aiState === 'medic_heal') {
          const curTarget = s.medicTarget;
          if (!curTarget || !curTarget.alive || curTarget.hp >= curTarget.maxHp * 0.96 || s.healCd > 0.25) {
            s.aiState = 'advance';
            s.medicTarget = null;
            setSoldierWeaponSlotVisible(s.rig, 'primary');
          } else {
            s.yaw = Math.atan2(curTarget.x - s.x, curTarget.z - s.z);
            crouchTarget = 0.78;
            healTarget = 1.0;
            if (!s.rig.medkitGroup.visible) setSoldierWeaponSlotVisible(s.rig, 'medkit');
            if (s.stateTimer <= 0) {
              this.performHealAt(s);
              s.aiState = 'seek_cover';
              s.medicTarget = null;
              setSoldierWeaponSlotVisible(s.rig, 'primary');
              const cv = nearestTrenchCover(s.x, s.z, s.team);
              s.coverX = cv.x;
              s.coverZ = cv.z;
              s.coverYaw = cv.faceYaw;
            }
          }
        } else if (patient && s.healCd <= 1.2) {
          s.aiState = 'medic_move';
          s.medicTarget = patient;
          const distP = Math.hypot(patient.x - s.x, patient.z - s.z);
          if (distP > 3.0) {
            moveToward(patient.x, patient.z, 1.25);
            speedNorm = 1.25;
            isSprinting = distP > 8;
            crouchTarget = s.suppressedT > 0.4 ? 0.35 : 0;
          } else if (s.healCd <= 0) {
            s.aiState = 'medic_heal';
            s.stateTimer = 1.65;
            setSoldierWeaponSlotVisible(s.rig, 'medkit');
            crouchTarget = 0.78;
            healTarget = 1.0;
          } else {
            crouchTarget = 0.72;
          }
        } else {
          if (s.rig.medkitGroup.visible) setSoldierWeaponSlotVisible(s.rig, 'primary');
          if (s.hp < s.maxHp * 0.72 && s.healCd <= 0) {
            this.performHealAt(s);
          }
          if (s.aiState === 'medic_move') s.aiState = 'seek_cover';
        }
      }

      // ---------- B) WOUNDED SOLDIER AI: actively look for an allied medic ----------
      if (
        !roleSpec.hasMedkit &&
        s.hp < s.maxHp * 0.62 &&
        s.aiState !== 'medic_heal' &&
        s.aiState !== 'medic_move'
      ) {
        const bestMedic = s.cachedMedic && s.cachedMedic.alive ? s.cachedMedic : null;
        const bestMedDist = bestMedic ? Math.hypot(bestMedic.x - s.x, bestMedic.z - s.z) : Infinity;

        if (bestMedic) {
          s.aiState = 'seek_medic';
          if (bestMedDist > 3.6) {
            moveToward(bestMedic.x, bestMedic.z, 1.24);
            speedNorm = 1.2;
            isSprinting = bestMedDist > 10;
            crouchTarget = 0.25;
          } else {
            // Wait crouched next to medic while receiving treatment
            crouchTarget = 0.85;
            if (best) {
              s.yaw = Math.atan2(best.x - s.x, best.z - s.z);
              aimingFlag = true;
              tryFireAtBest();
            }
          }
        } else if (s.aiState === 'seek_medic') {
          s.aiState = 'seek_cover';
        }
      } else if (s.aiState === 'seek_medic' && s.hp >= s.maxHp * 0.62) {
        s.aiState = 'seek_cover';
      }

      // ---------- C) TRENCH COVER, SUPPRESSION, PEEK & FIRE STATE MACHINE ----------
      if (s.aiState !== 'medic_heal' && s.aiState !== 'medic_move' && s.aiState !== 'seek_medic') {
        const shouldTakeCover =
          s.suppressedT > 0.25 ||
          s.hp < s.maxHp * 0.82 ||
          s.role === 'sniper' ||
          s.role === 'mg';

        if (s.aiState === 'advance' && shouldTakeCover && bestDist < 125) {
          const cv = nearestTrenchCover(s.x, s.z, s.team);
          s.coverX = cv.x;
          s.coverZ = cv.z;
          s.coverYaw = cv.faceYaw;
          s.aiState = 'seek_cover';
          s.stateTimer = 4.0;
        }

        if (s.aiState === 'seek_cover') {
          const dc = moveToward(s.coverX, s.coverZ, s.suppressedT > 0.5 ? 1.32 : 1.15);
          if (dc > 0.85) {
            speedNorm = 1.2;
            isSprinting = s.suppressedT > 0.4 || dc > 10;
            crouchTarget = s.suppressedT > 0.6 ? 0.32 : 0.1;
          } else {
            s.aiState = 'in_cover';
            s.stateTimer = 1.0 + Math.random() * 1.65;
            s.yaw = best ? Math.atan2(best.x - s.x, best.z - s.z) : s.coverYaw;
          }
          if (s.stateTimer <= 0) {
            s.aiState = 'in_cover';
            s.stateTimer = 1.2 + Math.random() * 1.2;
          }
        } else if (s.aiState === 'in_cover') {
          // Hide low inside the trench behind the parapet
          crouchTarget = 0.96;
          peekTarget = 0;
          aimingFlag = false;
          s.yaw = best ? Math.atan2(best.x - s.x, best.z - s.z) : s.coverYaw;
          if (s.stateTimer <= 0) {
            s.aiState = 'peek_fire';
            s.stateTimer = 1.3 + Math.random() * 1.25;
          }
        } else if (s.aiState === 'peek_fire') {
          // Step up onto the fire-step, peek over the sandbags & shoot from safe position
          crouchTarget = 0.72;
          peekTarget = 1.0;
          aimingFlag = Boolean(best && bestDist < roleSpec.botEngageDist);
          if (best) {
            s.yaw = Math.atan2(best.x - s.x, best.z - s.z);
            tryFireAtBest();
          }
          if (s.stateTimer <= 0) {
            if (s.suppressedT <= 0.1 && bestDist > 62 && Math.random() < 0.32 && s.role === 'soldier') {
              s.aiState = 'advance';
              s.stateTimer = 2.6 + Math.random() * 2.0;
            } else {
              s.aiState = 'in_cover';
              s.stateTimer = 1.15 + Math.random() * 1.75;
            }
          }
        } else {
          // Advance & weave toward enemy / objective across No Man's Land
          if (best) {
            const dx = best.x - s.x;
            const dz = best.z - s.z;
            s.yaw = Math.atan2(dx, dz);
            s.strafeT -= dt;
            if (s.strafeT <= 0) {
              s.strafeDir = -s.strafeDir;
              s.strafeT = 0.9 + Math.random() * 1.4;
            }
            const speed = roleSpec.walkSpeed * 1.08 + (i % 3) * 0.25;
            const inv = 1 / Math.max(0.1, bestDist);
            const preferredMin = s.role === 'sniper' ? 58 : s.role === 'mg' ? 32 : 9;
            if (bestDist > preferredMin) {
              const weave = bestDist < 38 ? 0.28 : 0.12;
              s.x += (dx * inv + -dz * inv * s.strafeDir * weave) * speed * dt;
              s.z += (dz * inv + dx * inv * s.strafeDir * weave) * speed * dt;
            } else {
              s.x += -dz * inv * s.strafeDir * speed * 0.85 * dt;
              s.z += dx * inv * s.strafeDir * speed * 0.85 * dt;
            }
            s.y = this.world.heightAt(s.x, s.z);
            s.walkPhase += dt * (speed * 1.65);
            speedNorm = 1.05;
            isSprinting = bestDist > 68;
            aimingFlag = bestDist < roleSpec.botEngageDist;
            tryFireAtBest();
            if (s.stateTimer <= 0 && bestDist < 95) {
              const cv = nearestTrenchCover(s.x, s.z, s.team);
              s.coverX = cv.x;
              s.coverZ = cv.z;
              s.coverYaw = cv.faceYaw;
              s.aiState = 'seek_cover';
              s.stateTimer = 3.5;
            }
          } else {
            const sa = this.world.spawnA(0);
            const sb = this.world.spawnB(0);
            const tx = (sa.x + sb.x) * 0.5;
            const tz = (sa.z + sb.z) * 0.5;
            const d = moveToward(tx, tz, 1.05);
            if (d > 4) speedNorm = 1.0;
          }
        }
      }

      // Smoothly blend crouch, peek & healing animation weights
      const blendRate = Math.min(1, dt * 7.5);
      s.crouchAmt += (crouchTarget - s.crouchAmt) * blendRate;
      s.peekAmt += (peekTarget - s.peekAmt) * blendRate;
      s.healAnimAmt += (healTarget - s.healAnimAmt) * blendRate;

      // Reuse scratch object & throttle distant soldiers (> 65m) to every 2nd frame for smooth 40x40 performance
      const ldx = s.x - listenerPos.x;
      const ldz = s.z - listenerPos.z;
      if (ldx * ldx + ldz * ldz <= 4225 || ((i + fc) & 1) === 0) {
        anim.phase = s.walkPhase;
        anim.speedNorm = speedNorm;
        anim.sprint = isSprinting;
        anim.aiming = aimingFlag;
        anim.recoil = s.recoil;
        anim.reloading = s.aiState === 'in_cover' && s.stateTimer < 0.7 && s.suppressedT > 0;
        anim.knifeSwing = 0;
        anim.fallT = 0;
        anim.idleTime = this.animTime + i * 0.43;
        anim.crouch = s.crouchAmt;
        anim.peek = s.peekAmt;
        anim.healing = s.healAnimAmt;
        updateSoldierSkeleton(s.rig, anim);
      }

      if (allTanks.length > 0) {
        for (const tk of allTanks) {
          if (!tk.alive) continue;
          const tdx = s.x - tk.root.position.x;
          const tdz = s.z - tk.root.position.z;
          if (tdx * tdx + tdz * tdz < 12.96 && s.team !== tk.team) {
            this.killSoldier(s, tk.team);
            break;
          }
        }
      }

      s.rig.root.position.set(s.x, s.y, s.z);
      s.rig.root.rotation.y = s.yaw;
    }
  }

  stop(): void {
    this.active = false;
    if (this.player) {
      this.root.remove(this.player.rig.root);
      this.player = null;
    }
    for (const s of this.soldiers) this.root.remove(s.rig.root);
    this.soldiers.length = 0;
    for (const b of this.bullets) {
      b.vis.group.visible = false;
      this.bulletPool.push(b.vis);
    }
    this.bullets.length = 0;
    for (const sp of this.sparks) {
      sp.mesh.visible = false;
      this.sparkPool.push(sp.mesh);
    }
    this.sparks.length = 0;
    for (const hp of this.healPulses) {
      this.root.remove(hp.ring);
      (hp.ring.material as THREE.Material).dispose();
    }
    this.healPulses.length = 0;
    for (const sh of this.shells) {
      this.root.remove(sh.mesh, sh.warnRing);
      (sh.warnRing.material as THREE.Material).dispose();
    }
    this.shells.length = 0;
    for (const ex of this.explosions) {
      this.root.remove(ex.flash, ex.ring, ex.smoke);
      (ex.flash.material as THREE.Material).dispose();
      (ex.ring.material as THREE.Material).dispose();
      (ex.smoke.material as THREE.Material).dispose();
      for (const d of ex.debris) this.root.remove(d.mesh);
    }
    this.explosions.length = 0;
    this.clearBloodFx();
    this.palA?.dispose();
    this.palB?.dispose();
    this.palA = null;
    this.palB = null;
  }

  dispose(): void {
    this.stop();
    for (const vis of this.bulletPool) this.root.remove(vis.group);
    this.bulletPool.length = 0;
    for (const sp of this.sparkPool) this.root.remove(sp);
    this.sparkPool.length = 0;
    for (const bd of this.bloodDropPool) this.root.remove(bd);
    this.bloodDropPool.length = 0;
    for (const bm of this.bloodMistPool) this.root.remove(bm);
    this.bloodMistPool.length = 0;
    for (const dc of this.bloodDecals) this.root.remove(dc.mesh);
    this.bloodDecals.length = 0;
    this.scene.remove(this.root);
    this.sharedGeos.dispose();
    this.tracerGeo.dispose();
    this.bulletTipGeo.dispose();
    this.sparkGeo.dispose();
    this.healRingGeo.dispose();
    this.tracerMatA.dispose();
    this.tracerTipMatA.dispose();
    this.tracerMatB.dispose();
    this.tracerTipMatB.dispose();
    this.sparkMat.dispose();
    this.shellGeo.dispose();
    this.shellMat.dispose();
    this.warnGeo.dispose();
    this.warnMat.dispose();
    this.flashGeo.dispose();
    this.ringGeo.dispose();
    this.smokeGeo.dispose();
    this.dirtGeo.dispose();
    this.dirtMat.dispose();
    this.bloodDropGeo.dispose();
    this.bloodMistGeo.dispose();
    this.bloodDecalGeo.dispose();
    this.bloodMat.dispose();
    this.bloodMistMat.dispose();
    this.bloodDecalMat.dispose();
  }
}
