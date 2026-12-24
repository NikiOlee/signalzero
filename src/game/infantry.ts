import * as THREE from 'three';

export const DEFAULT_BARRACKS_UNIT_ID = 'uk_ww2_infantry';
const BARRACKS_STORAGE_KEY = 'ironsky.barracks.v1';

export type HelmetType = 'brodie' | 'stahlhelm' | 'beret' | 'modern';
export type InfantryFaction = 'allies' | 'axis' | 'modern_west' | 'modern_east';
export type InfantryRoleId = 'soldier' | 'medic' | 'mg' | 'sniper';
export type InfantryWeaponSlot = 'primary' | 'pistol' | 'knife' | 'medkit';

export interface InfantryRoleSpec {
  id: InfantryRoleId;
  nameKey: string;
  shortKey: string;
  descKey: string;
  primaryNameKey: string;
  maxHp: number;
  /** Multiplier applied to incoming bullet/artillery damage (>1 = lighter armor, <1 = heavier). */
  damageTakenMult: number;
  walkSpeed: number;
  sprintSpeed: number;
  magSize: number;
  fireCd: number;
  reloadSec: number;
  bulletSpeed: number;
  bulletDmg: number;
  headDmg: number;
  spreadRad: number;
  adsFov: number;
  botEngageDist: number;
  botFireCdMin: number;
  botFireCdMax: number;
  hasMedkit: boolean;
  /** Stat display ratings (1..100) for role selection UI. */
  uiArmor: number;
  uiSpeed: number;
  uiFirepower: number;
}

export const INFANTRY_ROLES: readonly InfantryRoleSpec[] = [
  {
    id: 'soldier',
    nameKey: 'roleSoldierName',
    shortKey: 'roleSoldierShort',
    descKey: 'roleSoldierDesc',
    primaryNameKey: 'weaponRifleWw2',
    maxHp: 100,
    damageTakenMult: 1.0,
    walkSpeed: 6.0,
    sprintSpeed: 9.4,
    magSize: 30,
    fireCd: 0.16,
    reloadSec: 1.55,
    bulletSpeed: 265,
    bulletDmg: 46,
    headDmg: 105,
    spreadRad: 0.012,
    adsFov: 42,
    botEngageDist: 175,
    botFireCdMin: 0.9,
    botFireCdMax: 1.55,
    hasMedkit: false,
    uiArmor: 60,
    uiSpeed: 65,
    uiFirepower: 62,
  },
  {
    id: 'medic',
    nameKey: 'roleMedicName',
    shortKey: 'roleMedicShort',
    descKey: 'roleMedicDesc',
    primaryNameKey: 'weaponRifleWw2',
    maxHp: 100,
    damageTakenMult: 1.0,
    walkSpeed: 6.2,
    sprintSpeed: 9.6,
    magSize: 30,
    fireCd: 0.17,
    reloadSec: 1.5,
    bulletSpeed: 258,
    bulletDmg: 42,
    headDmg: 96,
    spreadRad: 0.015,
    adsFov: 42,
    botEngageDist: 155,
    botFireCdMin: 1.05,
    botFireCdMax: 1.7,
    hasMedkit: true,
    uiArmor: 60,
    uiSpeed: 68,
    uiFirepower: 52,
  },
  {
    id: 'mg',
    nameKey: 'roleMgName',
    shortKey: 'roleMgShort',
    descKey: 'roleMgDesc',
    primaryNameKey: 'weaponHeavyMg',
    maxHp: 115,
    damageTakenMult: 0.9,
    walkSpeed: 5.3,
    sprintSpeed: 8.2,
    magSize: 100,
    fireCd: 0.085,
    reloadSec: 2.55,
    bulletSpeed: 250,
    bulletDmg: 32,
    headDmg: 68,
    spreadRad: 0.028,
    adsFov: 46,
    botEngageDist: 185,
    botFireCdMin: 0.34,
    botFireCdMax: 0.62,
    hasMedkit: false,
    uiArmor: 78,
    uiSpeed: 48,
    uiFirepower: 92,
  },
  {
    id: 'sniper',
    nameKey: 'roleSniperName',
    shortKey: 'roleSniperShort',
    descKey: 'roleSniperDesc',
    primaryNameKey: 'weaponSniperRifle',
    maxHp: 75,
    damageTakenMult: 1.38,
    walkSpeed: 7.6,
    sprintSpeed: 12.0,
    magSize: 5,
    fireCd: 1.15,
    reloadSec: 2.1,
    bulletSpeed: 375,
    bulletDmg: 98,
    headDmg: 185,
    spreadRad: 0.002,
    adsFov: 18,
    botEngageDist: 230,
    botFireCdMin: 1.9,
    botFireCdMax: 2.9,
    hasMedkit: false,
    uiArmor: 34,
    uiSpeed: 95,
    uiFirepower: 96,
  },
];

const ROLE_MAP = new Map<InfantryRoleId, InfantryRoleSpec>(INFANTRY_ROLES.map((r) => [r.id, r]));

export function getInfantryRoles(): readonly InfantryRoleSpec[] {
  return INFANTRY_ROLES;
}

export function getInfantryRole(id?: InfantryRoleId | string | null): InfantryRoleSpec {
  if (id && ROLE_MAP.has(id as InfantryRoleId)) return ROLE_MAP.get(id as InfantryRoleId)!;
  return INFANTRY_ROLES[0];
}

export function pickRandomInfantryRole(rng: () => number = Math.random): InfantryRoleId {
  // Balanced WW2 squad mix: mostly soldiers, plus medics, machine gunners, and snipers
  const r = rng();
  if (r < 0.42) return 'soldier';
  if (r < 0.64) return 'medic';
  if (r < 0.84) return 'mg';
  return 'sniper';
}

export interface InfantryUniformSpec {
  tunicHex: string;
  pantsHex: string;
  helmetHex: string;
  helmetType: HelmetType;
  webbingHex: string;
  bootHex: string;
  rifleHex: string;
  woodHex: string;
  skinHex: string;
  badgeHex: string;
}

export interface InfantryUnitDef {
  id: string;
  nameKey: string;
  shortNameKey: string;
  countryKey: string;
  eraKey: string;
  roleKey: string;
  descKey: string;
  faction: InfantryFaction;
  eraCode: 'ww2' | 'coldwar' | 'modern';
  uniform: InfantryUniformSpec;
  historicalEnemyIds: string[];
  playable: boolean;
}

export interface InfantryEnemyDef {
  id: string;
  nameKey: string;
  shortNameKey: string;
  countryKey: string;
  eraKey: string;
  faction: InfantryFaction;
  eraCode: 'ww2' | 'coldwar' | 'modern';
  uniform: InfantryUniformSpec;
}

export const BARRACKS_UNITS: readonly InfantryUnitDef[] = [
  {
    id: 'uk_ww2_infantry',
    nameKey: 'infUnitUkWw2Name',
    shortNameKey: 'infUnitUkWw2Short',
    countryKey: 'infCountryUk',
    eraKey: 'infEraWw2',
    roleKey: 'infRoleLineInfantry',
    descKey: 'infUnitUkWw2Desc',
    faction: 'allies',
    eraCode: 'ww2',
    uniform: {
      tunicHex: '#7A6E4D',
      pantsHex: '#6B6042',
      helmetHex: '#5E563B',
      helmetType: 'brodie',
      webbingHex: '#A79972',
      bootHex: '#231D17',
      rifleHex: '#2B2E31',
      woodHex: '#6B4423',
      skinHex: '#DFB692',
      badgeHex: '#C8232C',
    },
    historicalEnemyIds: ['ger_ww2_wehrmacht'],
    playable: true,
  },
];

export const INFANTRY_ENEMIES: readonly InfantryEnemyDef[] = [
  {
    id: 'ger_ww2_wehrmacht',
    nameKey: 'infEnemyWehrmachtName',
    shortNameKey: 'infEnemyWehrmachtShort',
    countryKey: 'infCountryGer',
    eraKey: 'infEraWw2',
    faction: 'axis',
    eraCode: 'ww2',
    uniform: {
      tunicHex: '#4E5A4F',
      pantsHex: '#424943',
      helmetHex: '#333936',
      helmetType: 'stahlhelm',
      webbingHex: '#1F1D1B',
      bootHex: '#181818',
      rifleHex: '#24272A',
      woodHex: '#5B391E',
      skinHex: '#DCBA98',
      badgeHex: '#9CA3AF',
    },
  },
];

const UNIT_MAP = new Map<string, InfantryUnitDef>(BARRACKS_UNITS.map((u) => [u.id, u]));
const ENEMY_MAP = new Map<string, InfantryEnemyDef>(INFANTRY_ENEMIES.map((e) => [e.id, e]));

export function getBarracksUnits(): readonly InfantryUnitDef[] {
  return BARRACKS_UNITS;
}

export function getBarracksUnit(id?: string | null): InfantryUnitDef {
  if (id && UNIT_MAP.has(id)) return UNIT_MAP.get(id)!;
  return BARRACKS_UNITS[0];
}

export function getInfantryEnemy(id?: string | null): InfantryEnemyDef {
  if (id && ENEMY_MAP.has(id)) return ENEMY_MAP.get(id)!;
  return INFANTRY_ENEMIES[0];
}

export function resolveHistoricalEnemyUnit(playerUnitId?: string | null, seed?: number): InfantryEnemyDef {
  const unit = getBarracksUnit(playerUnitId);
  const pool = unit.historicalEnemyIds
    .map((id) => ENEMY_MAP.get(id))
    .filter((e): e is InfantryEnemyDef => Boolean(e));
  if (pool.length === 0) return INFANTRY_ENEMIES[0];
  const idx = typeof seed === 'number' ? Math.abs(Math.floor(seed)) % pool.length : 0;
  return pool[idx];
}

/* ---------------- Persistent Barracks Selection ---------------- */

let selectedUnitIdMemory: string = DEFAULT_BARRACKS_UNIT_ID;
const barracksListeners = new Set<() => void>();

export function getSelectedBarracksUnitId(): string {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(BARRACKS_STORAGE_KEY);
      if (saved && UNIT_MAP.has(saved)) {
        selectedUnitIdMemory = saved;
        return saved;
      }
    }
  } catch {
    // ignore storage errors
  }
  return selectedUnitIdMemory;
}

export function setSelectedBarracksUnitId(id: string): boolean {
  const def = UNIT_MAP.get(id);
  if (!def || !def.playable) return false;
  selectedUnitIdMemory = def.id;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(BARRACKS_STORAGE_KEY, def.id);
    }
  } catch {
    // ignore quota errors
  }
  for (const fn of barracksListeners) fn();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('ironsky:barracks-changed', { detail: { unitId: def.id } }));
  }
  return true;
}

export function subscribeBarracks(fn: () => void): () => void {
  barracksListeners.add(fn);
  return () => barracksListeners.delete(fn);
}

export function resetBarracksForTests(): void {
  selectedUnitIdMemory = DEFAULT_BARRACKS_UNIT_ID;
}

/* ---------------- Articulated 3D Historical Soldier Builder ---------------- */

export type SoldierPose = 'stand' | 'sit';

export interface SoldierRig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  riflePivot: THREE.Group;
  primaryGroup: THREE.Group;
  pistolGroup: THREE.Group;
  knifeGroup: THREE.Group;
  medkitGroup: THREE.Group;
  muzzlePoint: THREE.Object3D;
  pose: SoldierPose;
  baseY: number;
  role: InfantryRoleId;
}

export interface SoldierMaterialPalette {
  tunic: THREE.MeshStandardMaterial;
  pants: THREE.MeshStandardMaterial;
  helmet: THREE.MeshStandardMaterial;
  webbing: THREE.MeshStandardMaterial;
  boot: THREE.MeshStandardMaterial;
  rifle: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  skin: THREE.MeshStandardMaterial;
  badge: THREE.MeshStandardMaterial;
  medicWhite: THREE.MeshStandardMaterial;
  medicRed: THREE.MeshStandardMaterial;
  medicBag: THREE.MeshStandardMaterial;
  bladeSteel: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export function createSoldierPalette(uniform: InfantryUniformSpec): SoldierMaterialPalette {
  const tunic = new THREE.MeshStandardMaterial({ color: uniform.tunicHex, roughness: 0.88, metalness: 0.02 });
  const pants = new THREE.MeshStandardMaterial({ color: uniform.pantsHex, roughness: 0.9, metalness: 0.02 });
  const helmet = new THREE.MeshStandardMaterial({ color: uniform.helmetHex, roughness: 0.56, metalness: 0.34 });
  const webbing = new THREE.MeshStandardMaterial({ color: uniform.webbingHex, roughness: 0.82, metalness: 0.05 });
  const boot = new THREE.MeshStandardMaterial({ color: uniform.bootHex, roughness: 0.62, metalness: 0.14 });
  const rifle = new THREE.MeshStandardMaterial({ color: uniform.rifleHex, roughness: 0.36, metalness: 0.72 });
  const wood = new THREE.MeshStandardMaterial({ color: uniform.woodHex, roughness: 0.7, metalness: 0.04 });
  const skin = new THREE.MeshStandardMaterial({ color: uniform.skinHex, roughness: 0.72, metalness: 0.02 });
  const badge = new THREE.MeshStandardMaterial({ color: uniform.badgeHex, roughness: 0.55, metalness: 0.25 });
  const medicWhite = new THREE.MeshStandardMaterial({ color: '#ece9df', roughness: 0.76, metalness: 0.04 });
  const medicRed = new THREE.MeshStandardMaterial({ color: '#b92626', roughness: 0.62, metalness: 0.08 });
  const medicBag = new THREE.MeshStandardMaterial({ color: '#bfb79f', roughness: 0.86, metalness: 0.02 });
  const bladeSteel = new THREE.MeshStandardMaterial({ color: '#aeb5bc', roughness: 0.24, metalness: 0.88 });
  return {
    tunic,
    pants,
    helmet,
    webbing,
    boot,
    rifle,
    wood,
    skin,
    badge,
    medicWhite,
    medicRed,
    medicBag,
    bladeSteel,
    dispose: () => {
      tunic.dispose();
      pants.dispose();
      helmet.dispose();
      webbing.dispose();
      boot.dispose();
      rifle.dispose();
      wood.dispose();
      skin.dispose();
      badge.dispose();
      medicWhite.dispose();
      medicRed.dispose();
      medicBag.dispose();
      bladeSteel.dispose();
    },
  };
}

export interface SoldierSharedGeos {
  torso: THREE.BufferGeometry;
  pelvis: THREE.BufferGeometry;
  pack: THREE.BufferGeometry;
  strap: THREE.BufferGeometry;
  belt: THREE.BufferGeometry;
  pouch: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  neck: THREE.BufferGeometry;
  brodieDome: THREE.BufferGeometry;
  brodieBrim: THREE.BufferGeometry;
  brodieBand: THREE.BufferGeometry;
  stahlDome: THREE.BufferGeometry;
  stahlSkirt: THREE.BufferGeometry;
  upperArm: THREE.BufferGeometry;
  foreArm: THREE.BufferGeometry;
  hand: THREE.BufferGeometry;
  thigh: THREE.BufferGeometry;
  shin: THREE.BufferGeometry;
  boot: THREE.BufferGeometry;
  stock: THREE.BufferGeometry;
  barrel: THREE.BufferGeometry;
  receiver: THREE.BufferGeometry;
  bayonet: THREE.BufferGeometry;
  eye: THREE.BufferGeometry;
  // Role-specific geometries
  medicDisc: THREE.BufferGeometry;
  crossBarH: THREE.BufferGeometry;
  crossBarV: THREE.BufferGeometry;
  medicSatchel: THREE.BufferGeometry;
  armband: THREE.BufferGeometry;
  mgReceiver: THREE.BufferGeometry;
  mgBarrel: THREE.BufferGeometry;
  mgShroud: THREE.BufferGeometry;
  mgDrum: THREE.BufferGeometry;
  mgBipod: THREE.BufferGeometry;
  sniperBarrel: THREE.BufferGeometry;
  scopeTube: THREE.BufferGeometry;
  scopeRing: THREE.BufferGeometry;
  pistolSlide: THREE.BufferGeometry;
  pistolGrip: THREE.BufferGeometry;
  knifeHandle: THREE.BufferGeometry;
  knifeBlade: THREE.BufferGeometry;
  dispose: () => void;
}

export function createSoldierSharedGeos(): SoldierSharedGeos {
  const all: THREE.BufferGeometry[] = [];
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    all.push(g);
    return g;
  };
  return {
    torso: track(new THREE.BoxGeometry(0.42, 0.52, 0.24)),
    pelvis: track(new THREE.BoxGeometry(0.38, 0.16, 0.22)),
    pack: track(new THREE.BoxGeometry(0.3, 0.34, 0.14)),
    strap: track(new THREE.BoxGeometry(0.055, 0.52, 0.035)),
    belt: track(new THREE.BoxGeometry(0.435, 0.06, 0.255)),
    pouch: track(new THREE.BoxGeometry(0.11, 0.1, 0.065)),
    head: track(new THREE.SphereGeometry(0.125, 14, 12)),
    neck: track(new THREE.CylinderGeometry(0.055, 0.062, 0.09, 10)),
    brodieDome: track(new THREE.SphereGeometry(0.145, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5)),
    brodieBrim: track(new THREE.CylinderGeometry(0.245, 0.26, 0.022, 18)),
    brodieBand: track(new THREE.TorusGeometry(0.142, 0.012, 6, 16)),
    stahlDome: track(new THREE.SphereGeometry(0.148, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58)),
    stahlSkirt: track(new THREE.CylinderGeometry(0.148, 0.195, 0.11, 16, 1, true)),
    upperArm: track(new THREE.BoxGeometry(0.12, 0.28, 0.12)),
    foreArm: track(new THREE.BoxGeometry(0.105, 0.26, 0.105)),
    hand: track(new THREE.SphereGeometry(0.052, 8, 8)),
    thigh: track(new THREE.BoxGeometry(0.155, 0.4, 0.165)),
    shin: track(new THREE.BoxGeometry(0.13, 0.38, 0.135)),
    boot: track(new THREE.BoxGeometry(0.135, 0.1, 0.25)),
    stock: track(new THREE.BoxGeometry(0.05, 0.09, 0.72)),
    barrel: track(new THREE.CylinderGeometry(0.014, 0.016, 0.58, 8)),
    receiver: track(new THREE.BoxGeometry(0.048, 0.065, 0.22)),
    bayonet: track(new THREE.BoxGeometry(0.012, 0.026, 0.2)),
    eye: track(new THREE.SphereGeometry(0.014, 6, 6)),
    // Medic insignias & satchel
    medicDisc: track(new THREE.CylinderGeometry(0.062, 0.062, 0.012, 14)),
    crossBarH: track(new THREE.BoxGeometry(0.082, 0.024, 0.016)),
    crossBarV: track(new THREE.BoxGeometry(0.024, 0.082, 0.016)),
    medicSatchel: track(new THREE.BoxGeometry(0.24, 0.22, 0.13)),
    armband: track(new THREE.BoxGeometry(0.138, 0.095, 0.138)),
    // Heavy LMG
    mgReceiver: track(new THREE.BoxGeometry(0.085, 0.11, 0.38)),
    mgBarrel: track(new THREE.CylinderGeometry(0.022, 0.024, 0.68, 8)),
    mgShroud: track(new THREE.CylinderGeometry(0.036, 0.036, 0.42, 8)),
    mgDrum: track(new THREE.CylinderGeometry(0.095, 0.095, 0.07, 12)),
    mgBipod: track(new THREE.CylinderGeometry(0.008, 0.008, 0.26, 6)),
    // Sniper Rifle + Scope
    sniperBarrel: track(new THREE.CylinderGeometry(0.013, 0.016, 0.82, 8)),
    scopeTube: track(new THREE.CylinderGeometry(0.026, 0.022, 0.32, 10)),
    scopeRing: track(new THREE.CylinderGeometry(0.029, 0.029, 0.026, 8)),
    // Pistol
    pistolSlide: track(new THREE.BoxGeometry(0.038, 0.052, 0.22)),
    pistolGrip: track(new THREE.BoxGeometry(0.034, 0.11, 0.052)),
    // Knife
    knifeHandle: track(new THREE.BoxGeometry(0.03, 0.036, 0.12)),
    knifeBlade: track(new THREE.BoxGeometry(0.012, 0.034, 0.22)),
    dispose: () => {
      for (const g of all) g.dispose();
    },
  };
}

export function setSoldierWeaponSlotVisible(rig: SoldierRig, slot: InfantryWeaponSlot): void {
  rig.primaryGroup.visible = slot === 'primary';
  rig.pistolGroup.visible = slot === 'pistol';
  rig.knifeGroup.visible = slot === 'knife';
  rig.medkitGroup.visible = slot === 'medkit';
}

export function buildSoldierMesh(
  uniform: InfantryUniformSpec,
  palette: SoldierMaterialPalette,
  geos: SoldierSharedGeos,
  opts?: { pose?: SoldierPose; withRifle?: boolean; scale?: number; castShadow?: boolean; role?: InfantryRoleId },
): SoldierRig {
  const pose: SoldierPose = opts?.pose ?? 'stand';
  const withRifle = opts?.withRifle ?? true;
  const castShadow = opts?.castShadow ?? false;
  const role: InfantryRoleId = opts?.role ?? 'soldier';
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Legs
  const leftLeg = new THREE.Group();
  const rightLeg = new THREE.Group();
  leftLeg.position.set(-0.1, 0.84, 0);
  rightLeg.position.set(0.1, 0.84, 0);
  for (const leg of [leftLeg, rightLeg]) {
    const thigh = new THREE.Mesh(geos.thigh, palette.pants);
    thigh.position.y = -0.19;
    leg.add(thigh);
    const shin = new THREE.Mesh(geos.shin, palette.pants);
    shin.position.set(0, -0.54, 0);
    leg.add(shin);
    const boot = new THREE.Mesh(geos.boot, palette.boot);
    boot.position.set(0, -0.78, 0.05);
    leg.add(boot);
    if (pose === 'sit') {
      leg.rotation.x = -Math.PI * 0.48;
      shin.position.set(0, -0.26, -0.22);
      shin.rotation.x = Math.PI * 0.48;
      boot.position.set(0, -0.45, -0.17);
      boot.rotation.x = Math.PI * 0.48;
    }
    body.add(leg);
  }

  // Pelvis & torso (snipers wear slightly trimmer/lighter silhouette)
  const pelvis = new THREE.Mesh(geos.pelvis, palette.pants);
  pelvis.position.y = 0.86;
  body.add(pelvis);

  const torso = new THREE.Mesh(geos.torso, palette.tunic);
  torso.position.y = 1.18;
  if (role === 'sniper') {
    torso.scale.set(0.92, 1.0, 0.88);
  } else if (role === 'mg') {
    torso.scale.set(1.06, 1.0, 1.05);
  }
  body.add(torso);

  // Belt, ammo pouches, webbing cross-straps
  const belt = new THREE.Mesh(geos.belt, palette.webbing);
  belt.position.y = 0.96;
  body.add(belt);

  for (const sx of [-1, 1]) {
    if (role !== 'sniper') {
      const pouch = new THREE.Mesh(geos.pouch, palette.webbing);
      pouch.position.set(sx * 0.125, 0.99, 0.135);
      body.add(pouch);
    }

    const strap = new THREE.Mesh(geos.strap, palette.webbing);
    strap.position.set(sx * 0.1, 1.19, role === 'sniper' ? 0.114 : 0.128);
    strap.rotation.z = sx * 0.24;
    body.add(strap);

    const strapBack = new THREE.Mesh(geos.strap, palette.webbing);
    strapBack.position.set(sx * 0.1, 1.19, role === 'sniper' ? -0.114 : -0.128);
    strapBack.rotation.z = -sx * 0.24;
    body.add(strapBack);
  }

  // Role-specific back/side gear
  if (role === 'medic') {
    // Distinctive Medic canvas satchel bag on back/hip with white disc & red cross
    const satchel = new THREE.Mesh(geos.medicSatchel, palette.medicBag);
    satchel.position.set(0, 1.18, -0.185);
    body.add(satchel);
    const backDisc = new THREE.Mesh(geos.medicDisc, palette.medicWhite);
    backDisc.rotation.x = Math.PI / 2;
    backDisc.position.set(0, 1.18, -0.255);
    body.add(backDisc);
    const backH = new THREE.Mesh(geos.crossBarH, palette.medicRed);
    backH.position.set(0, 1.18, -0.262);
    body.add(backH);
    const backV = new THREE.Mesh(geos.crossBarV, palette.medicRed);
    backV.position.set(0, 1.18, -0.262);
    body.add(backV);
    // Side hip medical pouch
    const hipBag = new THREE.Mesh(geos.medicSatchel, palette.medicBag);
    hipBag.scale.set(0.62, 0.72, 0.75);
    hipBag.position.set(-0.24, 0.96, 0.02);
    body.add(hipBag);
  } else if (role !== 'sniper') {
    // Snipers drop the heavy backpack for lighter weight & faster sprint
    const pack = new THREE.Mesh(geos.pack, palette.webbing);
    pack.position.set(0, 1.21, -0.185);
    body.add(pack);
  }

  // Neck & head + iconic helmet
  const head = new THREE.Group();
  head.position.set(0, 1.5, 0);
  const neck = new THREE.Mesh(geos.neck, palette.skin);
  neck.position.y = -0.05;
  head.add(neck);
  const skull = new THREE.Mesh(geos.head, palette.skin);
  skull.position.y = 0.06;
  head.add(skull);

  for (const sx of [-1, 1]) {
    const e = new THREE.Mesh(geos.eye, palette.boot);
    e.position.set(sx * 0.044, 0.075, 0.11);
    head.add(e);
  }

  if (uniform.helmetType === 'brodie') {
    const dome = new THREE.Mesh(geos.brodieDome, palette.helmet);
    dome.scale.set(1.06, 0.68, 1.1);
    dome.position.set(0, 0.105, -0.005);
    head.add(dome);
    const brim = new THREE.Mesh(geos.brodieBrim, palette.helmet);
    brim.position.set(0, 0.11, -0.005);
    brim.scale.set(1.0, 1.0, 1.08);
    head.add(brim);
    const band = new THREE.Mesh(geos.brodieBand, palette.webbing);
    band.rotation.x = Math.PI / 2;
    band.position.set(0, 0.118, -0.005);
    head.add(band);
  } else {
    const dome = new THREE.Mesh(geos.stahlDome, palette.helmet);
    dome.scale.set(1.02, 0.94, 1.08);
    dome.position.set(0, 0.1, -0.01);
    head.add(dome);
    const skirt = new THREE.Mesh(geos.stahlSkirt, palette.helmet);
    skirt.position.set(0, 0.065, -0.032);
    skirt.rotation.x = 0.18;
    head.add(skirt);
  }

  // Medic helmet Red Cross badge on front (visible on both British Brodie & German Stahlhelm!)
  if (role === 'medic') {
    const hDisc = new THREE.Mesh(geos.medicDisc, palette.medicWhite);
    hDisc.scale.setScalar(0.86);
    hDisc.rotation.x = Math.PI / 2 - 0.35;
    hDisc.position.set(0, 0.175, 0.135);
    head.add(hDisc);
    const hH = new THREE.Mesh(geos.crossBarH, palette.medicRed);
    hH.scale.setScalar(0.86);
    hH.position.set(0, 0.177, 0.143);
    head.add(hH);
    const hV = new THREE.Mesh(geos.crossBarV, palette.medicRed);
    hV.scale.setScalar(0.86);
    hV.position.set(0, 0.177, 0.143);
    head.add(hV);
  }
  body.add(head);

  // Arms
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.275, 1.38, 0);
  const rightArm = new THREE.Group();
  rightArm.position.set(0.275, 1.38, 0);
  for (const [armIdx, arm] of [leftArm, rightArm].entries()) {
    const ua = new THREE.Mesh(geos.upperArm, palette.tunic);
    ua.position.y = -0.14;
    arm.add(ua);
    // White medic armband with red cross on upper arm
    if (role === 'medic' && armIdx === 0) {
      const band = new THREE.Mesh(geos.armband, palette.medicWhite);
      band.position.set(0, -0.12, 0);
      arm.add(band);
      const acH = new THREE.Mesh(geos.crossBarH, palette.medicRed);
      acH.scale.setScalar(0.72);
      acH.rotation.y = Math.PI / 2;
      acH.position.set(-0.072, -0.12, 0);
      arm.add(acH);
      const acV = new THREE.Mesh(geos.crossBarV, palette.medicRed);
      acV.scale.setScalar(0.72);
      acV.rotation.y = Math.PI / 2;
      acV.position.set(-0.072, -0.12, 0);
      arm.add(acV);
    }
    const fa = new THREE.Mesh(geos.foreArm, palette.tunic);
    fa.position.set(0, -0.34, 0.08);
    fa.rotation.x = -0.6;
    arm.add(fa);
    const h = new THREE.Mesh(geos.hand, palette.skin);
    h.position.set(0, -0.44, 0.19);
    arm.add(h);
    body.add(arm);
  }

  // Weapons pivot
  const riflePivot = new THREE.Group();
  riflePivot.position.set(0.21, 1.08, 0.24);
  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.04, role === 'sniper' ? 0.98 : 0.78);
  riflePivot.add(muzzlePoint);

  const primaryGroup = new THREE.Group();
  const pistolGroup = new THREE.Group();
  const knifeGroup = new THREE.Group();
  const medkitGroup = new THREE.Group();
  pistolGroup.visible = false;
  knifeGroup.visible = false;
  medkitGroup.visible = false;
  riflePivot.add(primaryGroup, pistolGroup, knifeGroup, medkitGroup);

  if (withRifle) {
    if (role === 'mg') {
      // Heavy Machine Gun: beefy receiver, cooling shroud, drum magazine, folded bipod
      const stock = new THREE.Mesh(geos.stock, palette.wood);
      stock.scale.set(1.25, 1.15, 0.75);
      stock.position.set(0, -0.01, -0.05);
      primaryGroup.add(stock);
      const recv = new THREE.Mesh(geos.mgReceiver, palette.rifle);
      recv.position.set(0, 0.04, 0.22);
      primaryGroup.add(recv);
      const shroud = new THREE.Mesh(geos.mgShroud, palette.rifle);
      shroud.rotation.x = Math.PI / 2;
      shroud.position.set(0, 0.05, 0.56);
      primaryGroup.add(shroud);
      const barrel = new THREE.Mesh(geos.mgBarrel, palette.rifle);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.05, 0.62);
      primaryGroup.add(barrel);
      const drum = new THREE.Mesh(geos.mgDrum, palette.rifle);
      drum.rotation.z = Math.PI / 2;
      drum.position.set(0.085, 0.045, 0.28);
      primaryGroup.add(drum);
      for (const bx of [-0.045, 0.045]) {
        const bp = new THREE.Mesh(geos.mgBipod, palette.rifle);
        bp.rotation.x = -0.35;
        bp.rotation.z = bx * 3;
        bp.position.set(bx, -0.08, 0.72);
        primaryGroup.add(bp);
      }
    } else if (role === 'sniper') {
      // Long-range Sniper Rifle with mounted telescopic optic
      const stock = new THREE.Mesh(geos.stock, palette.wood);
      stock.scale.set(0.95, 0.95, 1.08);
      stock.position.set(0, 0, 0.14);
      primaryGroup.add(stock);
      const recv = new THREE.Mesh(geos.receiver, palette.rifle);
      recv.position.set(0, 0.035, 0.16);
      primaryGroup.add(recv);
      const barrel = new THREE.Mesh(geos.sniperBarrel, palette.rifle);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.045, 0.64);
      primaryGroup.add(barrel);
      const scope = new THREE.Mesh(geos.scopeTube, palette.rifle);
      scope.rotation.x = Math.PI / 2;
      scope.position.set(0, 0.115, 0.22);
      primaryGroup.add(scope);
      for (const rz of [0.13, 0.3]) {
        const ring = new THREE.Mesh(geos.scopeRing, palette.boot);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(0, 0.115, rz);
        primaryGroup.add(ring);
      }
    } else {
      // Standard WWII Bolt-Action / Service Rifle (Lee-Enfield / Kar98k)
      const stock = new THREE.Mesh(geos.stock, palette.wood);
      stock.position.set(0, 0, 0.12);
      primaryGroup.add(stock);
      const recv = new THREE.Mesh(geos.receiver, palette.rifle);
      recv.position.set(0, 0.035, 0.16);
      primaryGroup.add(recv);
      const barrel = new THREE.Mesh(geos.barrel, palette.rifle);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.045, 0.52);
      primaryGroup.add(barrel);
      const bayo = new THREE.Mesh(geos.bayonet, palette.rifle);
      bayo.position.set(0, 0.015, 0.74);
      primaryGroup.add(bayo);
    }

    // Secondary Pistol
    const pSlide = new THREE.Mesh(geos.pistolSlide, palette.rifle);
    pSlide.position.set(0, 0.04, 0.22);
    pistolGroup.add(pSlide);
    const pGrip = new THREE.Mesh(geos.pistolGrip, palette.wood);
    pGrip.rotation.x = -0.22;
    pGrip.position.set(0, -0.025, 0.14);
    pistolGroup.add(pGrip);

    // Melee Knife
    const kHandle = new THREE.Mesh(geos.knifeHandle, palette.wood);
    kHandle.position.set(0, 0.02, 0.14);
    knifeGroup.add(kHandle);
    const kBlade = new THREE.Mesh(geos.knifeBlade, palette.bladeSteel);
    kBlade.position.set(0, 0.02, 0.31);
    knifeGroup.add(kBlade);

    // Held Medkit box for Medic
    const mBox = new THREE.Mesh(geos.medicSatchel, palette.medicWhite);
    mBox.scale.set(0.95, 0.72, 0.85);
    mBox.position.set(0, 0.03, 0.2);
    medkitGroup.add(mBox);
    const mH = new THREE.Mesh(geos.crossBarH, palette.medicRed);
    mH.position.set(0, 0.03, 0.26);
    medkitGroup.add(mH);
    const mV = new THREE.Mesh(geos.crossBarV, palette.medicRed);
    mV.position.set(0, 0.03, 0.26);
    medkitGroup.add(mV);

    if (pose === 'sit') {
      riflePivot.rotation.set(-0.95, 0.15, -0.12);
      riflePivot.position.set(0.24, 0.96, 0.28);
      leftArm.rotation.set(-0.55, 0.2, 0.12);
      rightArm.rotation.set(-0.62, -0.2, -0.1);
    } else {
      riflePivot.rotation.set(-0.1, -0.05, 0);
      leftArm.rotation.set(-0.78, 0.48, 0.15);
      rightArm.rotation.set(-0.68, -0.18, -0.12);
    }
  }
  body.add(riflePivot);

  const baseY = pose === 'sit' ? -0.34 : 0;
  body.position.y = baseY;

  if (castShadow) {
    root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });
  }
  if (opts?.scale && opts.scale !== 1) {
    root.scale.setScalar(opts.scale);
  }

  return {
    root,
    body,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    riflePivot,
    primaryGroup,
    pistolGroup,
    knifeGroup,
    medkitGroup,
    muzzlePoint,
    pose,
    baseY,
    role,
  };
}
