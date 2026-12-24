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
  type InfantryRoleId,
  type InfantryWeaponSlot,
  type SoldierMaterialPalette,
  type SoldierRig,
} from './infantry';

export interface InfantryBattleCallbacks {
  onArtilleryIncoming?: (dist: number) => void;
  onArtilleryBoom?: (dist: number, x: number, y: number, z: number) => void;
  onRifleShot?: (dist: number) => void;
  onShake?: (amount: number) => void;
  onTankSplash?: (tank: Tank, dmg: number, killerTeam: 'A' | 'B' | null) => void;
}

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
  spawnIdx: number;
}

interface ActiveBullet {
  team: 'A' | 'B';
  fromPlayer: boolean;
  mesh: THREE.Group;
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
const PISTOL_FIRE_CD = 0.24;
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
  private sparks: ImpactSpark[] = [];
  private healPulses: HealPulseFx[] = [];
  private shells: IncomingShell[] = [];
  private explosions: ExplosionFx[] = [];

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
  private playerKnifeAnimT = 0;

  private pendingTakeoverNotice = false;

  // Shared FX geometries & materials
  private readonly tracerGeo = new THREE.BoxGeometry(0.08, 0.08, 1.9);
  private readonly bulletTipGeo = new THREE.SphereGeometry(0.09, 6, 6);
  private readonly sparkGeo = new THREE.SphereGeometry(0.24, 6, 6);
  private readonly healRingGeo = new THREE.RingGeometry(0.9, 1.45, 28);
  private readonly tracerMatA = new THREE.MeshBasicMaterial({ color: 0xffe873 });
  private readonly tracerTipMatA = new THREE.MeshBasicMaterial({ color: 0xffffff });
  private readonly tracerMatB = new THREE.MeshBasicMaterial({ color: 0xff6e38 });
  private readonly tracerTipMatB = new THREE.MeshBasicMaterial({ color: 0xffd280 });
  private readonly sparkMat = new THREE.MeshBasicMaterial({ color: 0xffc668, transparent: true, opacity: 0.9 });
  private readonly shellGeo = new THREE.SphereGeometry(0.38, 8, 8);
  private readonly shellMat = new THREE.MeshBasicMaterial({ color: 0xff9f3a });
  private readonly warnGeo = new THREE.RingGeometry(ARTILLERY_BLAST_RADIUS - 0.9, ARTILLERY_BLAST_RADIUS, 28);
  private readonly warnMat = new THREE.MeshBasicMaterial({
    color: 0xff4526,
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  private readonly flashGeo = new THREE.SphereGeometry(3.2, 12, 10);
  private readonly ringGeo = new THREE.RingGeometry(1.5, 4.2, 24);
  private readonly smokeGeo = new THREE.SphereGeometry(2.8, 10, 8);
  private readonly dirtGeo = new THREE.DodecahedronGeometry(0.45, 0);
  private readonly dirtMat = new THREE.MeshStandardMaterial({ color: 0x4b3d2b, roughness: 0.96 });
  private readonly _tmpDir = new THREE.Vector3();

  constructor(scene: THREE.Scene, world: GameWorld) {
    this.scene = scene;
    this.world = world;
    this.root.name = 'infantry_battle_root';
    this.scene.add(this.root);
    this.warnGeo.rotateX(-Math.PI / 2);
    this.ringGeo.rotateX(-Math.PI / 2);
    this.healRingGeo.rotateX(-Math.PI / 2);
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
    nextSoldier.fallT = 0;
    nextSoldier.respawnT = 0;
    const nextRole = getInfantryRole(nextSoldier.role);
    this.player = nextSoldier;
    this.playerSlot = 'primary';
    this.playerMaxAmmo = nextRole.magSize;
    this.playerAmmo = nextRole.magSize;
    this.playerPistolAmmo = PISTOL_MAX_AMMO;
    this.playerReloadT = 0;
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
      return true;
    }
    if (this.playerReloadT > 0 || this.playerAmmo >= this.playerMaxAmmo) return false;
    this.playerReloadT = getInfantryRole(this.player.role).reloadSec;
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

    this.playerFireCd = Math.max(0, this.playerFireCd - dt);
    p.healCd = Math.max(0, p.healCd - dt);
    if (this.playerKnifeAnimT > 0) {
      this.playerKnifeAnimT = Math.max(0, this.playerKnifeAnimT - dt);
      p.rig.riflePivot.rotation.y = -0.05 + Math.sin((this.playerKnifeAnimT / 0.24) * Math.PI) * 0.85;
    } else {
      p.rig.riflePivot.rotation.y = -0.05;
    }

    if (this.playerReloadT > 0) {
      this.playerReloadT -= dt;
      if (this.playerReloadT <= 0) {
        this.playerReloadT = 0;
        if (this.playerSlot === 'pistol') {
          this.playerPistolAmmo = PISTOL_MAX_AMMO;
        } else {
          this.playerAmmo = this.playerMaxAmmo;
        }
      }
    }

    if (!p.alive) {
      p.fallT = Math.min(1, p.fallT + dt * 3.5);
      p.rig.root.rotation.x = p.fallT * (Math.PI * 0.48);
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

    // Face camera forward direction (over-the-shoulder shooter alignment)
    const fwdX = -Math.sin(camYaw);
    const fwdZ = -Math.cos(camYaw);
    const rightX = Math.cos(camYaw);
    const rightZ = -Math.sin(camYaw);
    p.yaw = Math.atan2(fwdX, fwdZ);

    const roleSpec = getInfantryRole(p.role);
    let mx = fwdX * forwardInput + rightX * rightInput;
    let mz = fwdZ * forwardInput + rightZ * rightInput;
    const len = Math.hypot(mx, mz);
    if (len > 0.01) {
      const speed = sprint && forwardInput > 0 ? roleSpec.sprintSpeed : roleSpec.walkSpeed;
      mx = (mx / len) * speed;
      mz = (mz / len) * speed;
      const half = Math.max(40, (this.world.size || 240) * 0.44);
      const nextX = Math.max(-half, Math.min(half, p.x + mx * dt));
      const nextZ = Math.max(-half, Math.min(half, p.z + mz * dt));
      p.x = nextX;
      p.z = nextZ;
      p.walkPhase += dt * (sprint ? 12.6 : 8.8) * (roleSpec.walkSpeed / 6.0);
      p.rig.leftLeg.rotation.x = Math.sin(p.walkPhase) * 0.48;
      p.rig.rightLeg.rotation.x = -Math.sin(p.walkPhase) * 0.48;
    } else {
      p.rig.leftLeg.rotation.x *= 0.8;
      p.rig.rightLeg.rotation.x *= 0.8;
    }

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
      }
      this.spawnPlayerShot(p, origin, dir, 210, 28, 62, 0.018);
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
    }

    this.spawnPlayerShot(
      p,
      origin,
      dir,
      roleSpec.bulletSpeed,
      roleSpec.bulletDmg,
      roleSpec.headDmg,
      roleSpec.spreadRad,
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
  ): void {
    const dLen = Math.max(1e-5, dir.length());
    const dx = dir.x / dLen;
    const dy = dir.y / dLen;
    const dz = dir.z / dLen;

    const aimPointX = origin.x + dx * 130;
    const aimPointY = origin.y + dy * 130;
    const aimPointZ = origin.z + dz * 130;
    const muzzleX = p.x + Math.sin(p.yaw) * 0.7;
    const muzzleY = p.y + 1.38;
    const muzzleZ = p.z + Math.cos(p.yaw) * 0.7;
    const vx0 = aimPointX - muzzleX;
    const vy0 = aimPointY - muzzleY;
    const vz0 = aimPointZ - muzzleZ;
    const vLen = Math.max(1e-4, Math.hypot(vx0, vy0, vz0));
    const spX = (Math.random() - 0.5) * spreadRad;
    const spY = (Math.random() - 0.5) * spreadRad;
    const spZ = (Math.random() - 0.5) * spreadRad;

    this.spawnBullet(
      muzzleX,
      muzzleY,
      muzzleZ,
      (vx0 / vLen + spX) * speed,
      (vy0 / vLen + spY) * speed,
      (vz0 / vLen + spZ) * speed,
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
      healCd: 2.5 + Math.random() * 3.5,
      walkPhase: Math.random() * Math.PI * 2,
      strafeDir: Math.random() < 0.5 ? -1 : 1,
      strafeT: 1.5 + Math.random() * 2.5,
      fallT: 0,
      spawnIdx: idx,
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
    const group = new THREE.Group();
    const tail = new THREE.Mesh(this.tracerGeo, team === 'A' ? this.tracerMatA : this.tracerMatB);
    tail.position.z = -1.45;
    const tip = new THREE.Mesh(this.bulletTipGeo, team === 'A' ? this.tracerTipMatA : this.tracerTipMatB);
    tip.position.z = 0.2;
    group.add(tail, tip);
    group.position.set(ax, ay, az);
    this._tmpDir.set(ax + vx, ay + vy, az + vz);
    group.lookAt(this._tmpDir);
    this.root.add(group);
    this.bullets.push({
      team,
      fromPlayer,
      mesh: group,
      x: ax,
      y: ay,
      z: az,
      vx,
      vy,
      vz,
      dmg,
      headDmg,
      life: 1.6,
    });
  }

  private spawnSpark(x: number, y: number, z: number, scale = 1): void {
    const mesh = new THREE.Mesh(this.sparkGeo, this.sparkMat.clone());
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(scale);
    this.root.add(mesh);
    this.sparks.push({ mesh, life: 0.11, maxLife: 0.11 });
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
    for (let i = 0; i < 16; i++) {
      const dm = new THREE.Mesh(this.dirtGeo, this.dirtMat);
      dm.position.set(x, y + 0.8, z);
      const a = (Math.PI * 2 * i) / 16 + (Math.random() - 0.5) * 0.3;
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

    // 4. Step real flying bullets with swept segment collision & class armor multiplier
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      const ox = b.x;
      const oy = b.y;
      const oz = b.z;
      b.vy -= 2.2 * dt;
      const nx = ox + b.vx * dt;
      const ny = oy + b.vy * dt;
      const nz = oz + b.vz * dt;
      const segX = nx - ox;
      const segY = ny - oy;
      const segZ = nz - oz;
      const segLenSq = Math.max(1e-6, segX * segX + segY * segY + segZ * segZ);

      let hit = false;
      for (let j = 0; j < this.soldiers.length; j++) {
        const s = this.soldiers[j];
        if (!s.alive || s.team === b.team) continue;
        const proj = Math.max(
          0,
          Math.min(1, ((s.x - ox) * segX + (s.y + 1.1 - oy) * segY + (s.z - oz) * segZ) / segLenSq),
        );
        const cx = ox + segX * proj;
        const cy = oy + segY * proj;
        const cz = oz + segZ * proj;
        const hitRad = b.fromPlayer ? 0.85 : 0.62;
        if (Math.hypot(cx - s.x, cz - s.z) <= hitRad && cy >= s.y - 0.1 && cy <= s.y + 2.1) {
          const isHead = cy >= s.y + 1.5;
          const armorMult = getInfantryRole(s.role).damageTakenMult;
          s.hp -= (isHead ? b.headDmg : b.dmg) * armorMult;
          this.spawnSpark(cx, cy, cz, isHead ? 1.45 : 0.95);
          if (s.hp <= 0) {
            this.killSoldier(s, b.team);
            if (b.fromPlayer) this.playerKills++;
          }
          hit = true;
          break;
        }
      }

      if (!hit && b.team === 'B' && this.player && this.player.alive) {
        const p = this.player;
        const proj = Math.max(
          0,
          Math.min(1, ((p.x - ox) * segX + (p.y + 1.1 - oy) * segY + (p.z - oz) * segZ) / segLenSq),
        );
        const cx = ox + segX * proj;
        const cy = oy + segY * proj;
        const cz = oz + segZ * proj;
        if (Math.hypot(cx - p.x, cz - p.z) <= 0.65 && cy >= p.y - 0.1 && cy <= p.y + 2.0) {
          const armorMult = getInfantryRole(p.role).damageTakenMult;
          p.hp = Math.max(0, p.hp - b.dmg * armorMult);
          cb.onShake?.(0.28);
          this.spawnSpark(cx, cy, cz, 0.9);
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

      if (!hit && ny <= this.world.heightAt(nx, nz)) {
        this.spawnSpark(nx, this.world.heightAt(nx, nz) + 0.12, nz, 0.8);
        hit = true;
      }

      b.x = nx;
      b.y = ny;
      b.z = nz;
      b.life -= dt;
      if (hit || b.life <= 0) {
        this.root.remove(b.mesh);
        this.bullets.splice(i, 1);
      } else {
        b.mesh.position.set(nx, ny, nz);
        this._tmpDir.set(nx + b.vx, ny + b.vy, nz + b.vz);
        b.mesh.lookAt(this._tmpDir);
      }
    }

    // 4b. Step impact sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.life -= dt;
      const u = Math.max(0, sp.life / sp.maxLife);
      (sp.mesh.material as THREE.MeshBasicMaterial).opacity = u;
      sp.mesh.scale.setScalar(0.6 + (1 - u) * 1.1);
      if (sp.life <= 0) {
        this.root.remove(sp.mesh);
        (sp.mesh.material as THREE.Material).dispose();
        this.sparks.splice(i, 1);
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

    // 5. Step infantry AI with role-specific speeds, weapons, ranges, and Medic healing!
    for (let i = 0; i < this.soldiers.length; i++) {
      const s = this.soldiers[i];
      if (!s.alive) {
        s.fallT = Math.min(1, s.fallT + dt * 3.2);
        s.rig.root.rotation.x = s.fallT * (Math.PI * 0.48);
        continue;
      }

      const roleSpec = getInfantryRole(s.role);

      // Medic bot passive healing ability for wounded teammates nearby
      if (roleSpec.hasMedkit) {
        s.healCd = Math.max(0, s.healCd - dt);
        if (s.healCd <= 0) {
          let needsHeal = s.hp < s.maxHp * 0.85;
          if (!needsHeal) {
            for (let j = 0; j < this.soldiers.length; j++) {
              const ally = this.soldiers[j];
              if (!ally.alive || ally.team !== s.team || ally === s) continue;
              if (ally.hp < ally.maxHp * 0.85 && Math.hypot(ally.x - s.x, ally.z - s.z) <= MEDKIT_RADIUS) {
                needsHeal = true;
                break;
              }
            }
          }
          if (
            !needsHeal &&
            this.player &&
            this.player.alive &&
            this.player.team === s.team &&
            this.player.hp < this.player.maxHp * 0.85 &&
            Math.hypot(this.player.x - s.x, this.player.z - s.z) <= MEDKIT_RADIUS
          ) {
            needsHeal = true;
          }
          if (needsHeal) this.performHealAt(s);
        }
      }

      // Find nearest living enemy soldier
      let best: ActiveSoldier | null = null;
      let bestDist = Infinity;
      for (let j = 0; j < this.soldiers.length; j++) {
        const o = this.soldiers[j];
        if (!o.alive || o.team === s.team) continue;
        const d = Math.hypot(o.x - s.x, o.z - s.z);
        if (d < bestDist) {
          bestDist = d;
          best = o;
        }
      }
      if (s.team === 'B' && this.player && this.player.alive) {
        const pd = Math.hypot(this.player.x - s.x, this.player.z - s.z);
        if (pd < bestDist) {
          bestDist = pd;
          best = this.player;
        }
      }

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
        let moveX = 0;
        let moveZ = 0;
        const inv = 1 / Math.max(0.1, bestDist);
        const preferredMin = s.role === 'sniper' ? 58 : s.role === 'mg' ? 32 : 9;
        if (bestDist > preferredMin) {
          const weave = bestDist < 38 ? 0.28 : 0.12;
          moveX = (dx * inv + -dz * inv * s.strafeDir * weave) * speed;
          moveZ = (dz * inv + dx * inv * s.strafeDir * weave) * speed;
        } else {
          moveX = -dz * inv * s.strafeDir * speed * 0.85;
          moveZ = dx * inv * s.strafeDir * speed * 0.85;
        }
        s.x += moveX * dt;
        s.z += moveZ * dt;
        s.y = this.world.heightAt(s.x, s.z);
        s.walkPhase += dt * (speed * 1.65);
        s.rig.leftLeg.rotation.x = Math.sin(s.walkPhase) * 0.56;
        s.rig.rightLeg.rotation.x = -Math.sin(s.walkPhase) * 0.56;

        s.fireCd -= dt;
        if (s.fireCd <= 0 && bestDist < roleSpec.botEngageDist) {
          s.fireCd =
            roleSpec.botFireCdMin + Math.random() * (roleSpec.botFireCdMax - roleSpec.botFireCdMin);
          const accFactor = s.role === 'sniper' ? 0.018 : s.role === 'mg' ? 0.085 : 0.055;
          const jitter = Math.min(4.2, bestDist * accFactor);
          const aimX = best.x + (Math.random() - 0.5) * jitter;
          const aimY = best.y + 1.15 + (Math.random() - 0.5) * 0.7;
          const aimZ = best.z + (Math.random() - 0.5) * jitter;
          const sx0 = s.x + Math.sin(s.yaw) * 0.55;
          const sy0 = s.y + 1.28;
          const sz0 = s.z + Math.cos(s.yaw) * 0.55;
          const bdx = aimX - sx0;
          const bdy = aimY - sy0;
          const bdz = aimZ - sz0;
          const bLen = Math.max(1e-4, Math.hypot(bdx, bdy, bdz));
          const bSpd = s.role === 'sniper' ? 280 : 175;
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
          const distToPlayer = Math.hypot(s.x - listenerPos.x, s.z - listenerPos.z);
          if (distToPlayer < 135) cb.onRifleShot?.(distToPlayer);
        }
      } else {
        const sa = this.world.spawnA(0);
        const sb = this.world.spawnB(0);
        const tx = (sa.x + sb.x) * 0.5;
        const tz = (sa.z + sb.z) * 0.5;
        const dx = tx - s.x;
        const dz = tz - s.z;
        const d = Math.hypot(dx, dz);
        if (d > 4) {
          const speed = roleSpec.walkSpeed * 1.05;
          s.yaw = Math.atan2(dx, dz);
          s.x += (dx / d) * speed * dt;
          s.z += (dz / d) * speed * dt;
          s.y = this.world.heightAt(s.x, s.z);
          s.walkPhase += dt * (speed * 1.6);
          s.rig.leftLeg.rotation.x = Math.sin(s.walkPhase) * 0.56;
          s.rig.rightLeg.rotation.x = -Math.sin(s.walkPhase) * 0.56;
        }
      }

      for (const tk of allTanks) {
        if (!tk.alive) continue;
        const d = Math.hypot(s.x - tk.root.position.x, s.z - tk.root.position.z);
        if (d < 3.6 && s.team !== tk.team) {
          this.killSoldier(s, tk.team);
          break;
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
    for (const b of this.bullets) this.root.remove(b.mesh);
    this.bullets.length = 0;
    for (const sp of this.sparks) {
      this.root.remove(sp.mesh);
      (sp.mesh.material as THREE.Material).dispose();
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
    this.palA?.dispose();
    this.palB?.dispose();
    this.palA = null;
    this.palB = null;
  }

  dispose(): void {
    this.stop();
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
  }
}
