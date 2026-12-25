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
    fireCd: 0.1,
    reloadSec: 1.55,
    bulletSpeed: 900,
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
    fireCd: 0.1,
    reloadSec: 1.5,
    bulletSpeed: 860,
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
    bulletSpeed: 920,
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
    fireCd: 1.46,
    reloadSec: 2.1,
    bulletSpeed: 1300,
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

/* ---------------- Articulated 3D Realistic Soldier & 12-Joint Skeleton ---------------- */

export type SoldierPose = 'stand' | 'sit';

/**
 * Named movable skeletal joints for realistic animation:
 * head, chest (neck/upper torso), pelvis, shoulders (2), elbows (2),
 * hands (2), knees (2), and feet (2).
 */
export interface SoldierJoints {
  pelvis: THREE.Group;
  chest: THREE.Group;
  head: THREE.Group;
  leftShoulder: THREE.Group;
  rightShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightElbow: THREE.Group;
  leftHand: THREE.Group;
  rightHand: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
  leftFoot: THREE.Group;
  rightFoot: THREE.Group;
}

export interface SoldierRig {
  root: THREE.Group;
  body: THREE.Group; // alias to pelvis for backwards compatibility
  head: THREE.Group;
  leftArm: THREE.Group; // alias to leftShoulder
  rightArm: THREE.Group; // alias to rightShoulder
  leftLeg: THREE.Group; // left hip pivot
  rightLeg: THREE.Group; // right hip pivot
  joints: SoldierJoints;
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

export interface SoldierAnimParams {
  phase: number;
  speedNorm: number; // 0 = idle, 1 = walk, ~1.5 = sprint
  sprint: boolean;
  aiming: boolean;
  recoil: number; // 0..1
  reloading: boolean;
  knifeSwing: number; // 0..1
  fallT: number; // 0 = alive, 0..1 = falling / dead crumple
  idleTime: number;
  crouch?: number; // 0..1 crouching behind trench cover
  peek?: number; // 0..1 peeking up over parapet to fire safely
  healing?: number; // 0..1 medic bandaging/healing ally animation
  prone?: number; // 0..1 lying flat on belly (menu sniper showcase)
}

export interface FirstPersonViewmodel {
  root: THREE.Group;
  weaponAnchor: THREE.Group;
  primaryGroup: THREE.Group;
  pistolGroup: THREE.Group;
  knifeGroup: THREE.Group;
  medkitGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  muzzleFlash: THREE.Group;
  boltHandle?: THREE.Group;
  primaryMag?: THREE.Group;
  topCover?: THREE.Group;
  pistolMag?: THREE.Group;
  pistolSlide?: THREE.Group;
  muzzleLocalY: number;
  muzzleLocalZ: number;
  primaryLeftPos: THREE.Vector3;
  primaryLeftRot: THREE.Euler;
  primaryRightPos: THREE.Vector3;
  primaryRightRot: THREE.Euler;
  pistolLeftPos: THREE.Vector3;
  pistolLeftRot: THREE.Euler;
  pistolRightPos: THREE.Vector3;
  pistolRightRot: THREE.Euler;
  setSlot: (slot: InfantryWeaponSlot) => void;
  setRoleVisibility: (role: InfantryRoleId) => void;
  dispose: () => void;
}

export interface SoldierMaterialPalette {
  tunic: THREE.MeshStandardMaterial;
  tunicDark: THREE.MeshStandardMaterial;
  pants: THREE.MeshStandardMaterial;
  helmet: THREE.MeshStandardMaterial;
  webbing: THREE.MeshStandardMaterial;
  leather: THREE.MeshStandardMaterial;
  boot: THREE.MeshStandardMaterial;
  rifle: THREE.MeshStandardMaterial;
  rifleDark: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  woodDark: THREE.MeshStandardMaterial;
  bakelite: THREE.MeshStandardMaterial;
  awpGreen: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  skin: THREE.MeshStandardMaterial;
  hair: THREE.MeshStandardMaterial;
  badge: THREE.MeshStandardMaterial;
  opticGlass: THREE.MeshStandardMaterial;
  medicWhite: THREE.MeshStandardMaterial;
  medicRed: THREE.MeshStandardMaterial;
  medicBag: THREE.MeshStandardMaterial;
  bladeSteel: THREE.MeshStandardMaterial;
  dispose: () => void;
}

function darkenHex(hex: string, factor: number): THREE.Color {
  return new THREE.Color(hex).multiplyScalar(factor);
}

function makeWoodGrainTex(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#c9a67d';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 2) {
    const wave = Math.sin(y * 0.22) * 14 + Math.cos(y * 0.08) * 9;
    const tone = Math.max(95, Math.min(220, 162 + wave));
    ctx.fillStyle = `rgba(${tone}, ${Math.round(tone * 0.72)}, ${Math.round(tone * 0.48)}, 0.42)`;
    ctx.fillRect(0, y, 128, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBrushedMetalTex(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#d4d8dc';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y++) {
    const n = 190 + Math.floor(Math.sin(y * 12.9898) * 24);
    ctx.fillStyle = `rgba(${n},${n},${n + 4},0.22)`;
    ctx.fillRect(0, y, 128, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFabricTex(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#e6e6e6';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 2) {
    for (let x = 0; x < 128; x += 2) {
      const twill = ((x + y) & 4) === 0 ? 10 : -8;
      const grain = Math.sin(x * 12.9898 + y * 78.233) * 6;
      const v = Math.max(185, Math.min(248, Math.round(224 + twill + grain)));
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeLeatherTex(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#dcdcdc';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 3) {
    for (let x = 0; x < 128; x += 3) {
      const n = Math.sin(x * 23.14 + y * 17.71) * 14 + Math.cos((x - y) * 9.3) * 8;
      const v = Math.max(175, Math.min(242, Math.round(212 + n)));
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, y, 3, 3);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSoldierPalette(uniform: InfantryUniformSpec): SoldierMaterialPalette {
  const woodTex = makeWoodGrainTex();
  const metalTex = makeBrushedMetalTex();
  const fabricTex = makeFabricTex();
  const leatherTex = makeLeatherTex();
  const tunic = new THREE.MeshStandardMaterial({ color: uniform.tunicHex, roughness: 0.9, metalness: 0.02, map: fabricTex });
  const tunicDark = new THREE.MeshStandardMaterial({ color: darkenHex(uniform.tunicHex, 0.72), roughness: 0.92, metalness: 0.02, map: fabricTex });
  const pants = new THREE.MeshStandardMaterial({ color: uniform.pantsHex, roughness: 0.92, metalness: 0.02, map: fabricTex });
  const helmet = new THREE.MeshStandardMaterial({ color: uniform.helmetHex, roughness: 0.44, metalness: 0.42, map: metalTex });
  const webbing = new THREE.MeshStandardMaterial({ color: uniform.webbingHex, roughness: 0.86, metalness: 0.03, map: fabricTex });
  const leather = new THREE.MeshStandardMaterial({ color: '#3b281a', roughness: 0.54, metalness: 0.1, map: leatherTex });
  const boot = new THREE.MeshStandardMaterial({ color: uniform.bootHex, roughness: 0.48, metalness: 0.16, map: leatherTex });
  const rifle = new THREE.MeshStandardMaterial({ color: uniform.rifleHex, roughness: 0.28, metalness: 0.84, map: metalTex });
  const rifleDark = new THREE.MeshStandardMaterial({ color: '#1b1d21', roughness: 0.36, metalness: 0.78, map: metalTex });
  const brass = new THREE.MeshStandardMaterial({ color: '#c89e48', roughness: 0.26, metalness: 0.9 });
  const wood = new THREE.MeshStandardMaterial({ color: '#9c5a2c', roughness: 0.58, metalness: 0.05, map: woodTex });
  const woodDark = new THREE.MeshStandardMaterial({ color: '#5c361c', roughness: 0.66, metalness: 0.04, map: woodTex });
  const bakelite = new THREE.MeshStandardMaterial({ color: '#8a3d1c', roughness: 0.42, metalness: 0.08 });
  const awpGreen = new THREE.MeshStandardMaterial({ color: '#4d6140', roughness: 0.64, metalness: 0.08 });
  const rubber = new THREE.MeshStandardMaterial({ color: '#17191c', roughness: 0.88, metalness: 0.04 });
  const skin = new THREE.MeshStandardMaterial({ color: uniform.skinHex, roughness: 0.66, metalness: 0.02 });
  const hair = new THREE.MeshStandardMaterial({ color: '#2f241c', roughness: 0.9, metalness: 0.02 });
  const badge = new THREE.MeshStandardMaterial({ color: uniform.badgeHex, roughness: 0.52, metalness: 0.25 });
  const opticGlass = new THREE.MeshStandardMaterial({ color: '#14445c', roughness: 0.05, metalness: 0.96 });
  const medicWhite = new THREE.MeshStandardMaterial({ color: '#ece9df', roughness: 0.76, metalness: 0.04 });
  const medicRed = new THREE.MeshStandardMaterial({ color: '#b92626', roughness: 0.58, metalness: 0.08 });
  const medicBag = new THREE.MeshStandardMaterial({ color: '#bfb79f', roughness: 0.88, metalness: 0.02, map: fabricTex });
  const bladeSteel = new THREE.MeshStandardMaterial({ color: '#bcc4cc', roughness: 0.2, metalness: 0.92, map: metalTex });
  return {
    tunic,
    tunicDark,
    pants,
    helmet,
    webbing,
    leather,
    boot,
    rifle,
    rifleDark,
    brass,
    wood,
    woodDark,
    bakelite,
    awpGreen,
    rubber,
    skin,
    hair,
    badge,
    opticGlass,
    medicWhite,
    medicRed,
    medicBag,
    bladeSteel,
    dispose: () => {
      woodTex?.dispose();
      metalTex?.dispose();
      fabricTex?.dispose();
      leatherTex?.dispose();
      tunic.dispose();
      tunicDark.dispose();
      pants.dispose();
      helmet.dispose();
      webbing.dispose();
      leather.dispose();
      boot.dispose();
      rifle.dispose();
      rifleDark.dispose();
      brass.dispose();
      wood.dispose();
      woodDark.dispose();
      bakelite.dispose();
      awpGreen.dispose();
      rubber.dispose();
      skin.dispose();
      hair.dispose();
      badge.dispose();
      opticGlass.dispose();
      medicWhite.dispose();
      medicRed.dispose();
      medicBag.dispose();
      bladeSteel.dispose();
    },
  };
}

export interface SoldierSharedGeos {
  // Anatomical torso & pelvis
  chest: THREE.BufferGeometry;
  waist: THREE.BufferGeometry;
  tunicSkirt: THREE.BufferGeometry;
  collar: THREE.BufferGeometry;
  shoulderPad: THREE.BufferGeometry;
  epaulette: THREE.BufferGeometry;
  lapel: THREE.BufferGeometry;
  pocket: THREE.BufferGeometry;
  placket: THREE.BufferGeometry;
  pelvis: THREE.BufferGeometry;
  pack: THREE.BufferGeometry;
  bedroll: THREE.BufferGeometry;
  strap: THREE.BufferGeometry;
  belt: THREE.BufferGeometry;
  buckle: THREE.BufferGeometry;
  pouch: THREE.BufferGeometry;
  canteen: THREE.BufferGeometry;
  // Head & neck
  head: THREE.BufferGeometry;
  jaw: THREE.BufferGeometry;
  nose: THREE.BufferGeometry;
  ear: THREE.BufferGeometry;
  brow: THREE.BufferGeometry;
  eye: THREE.BufferGeometry;
  neck: THREE.BufferGeometry;
  // Helmets
  brodieDome: THREE.BufferGeometry;
  brodieBrim: THREE.BufferGeometry;
  brodieBand: THREE.BufferGeometry;
  stahlDome: THREE.BufferGeometry;
  stahlSkirt: THREE.BufferGeometry;
  helmetInnerRim: THREE.BufferGeometry;
  chinStrap: THREE.BufferGeometry;
  // Limbs (lean anatomical tapers)
  upperArm: THREE.BufferGeometry;
  elbowJoint: THREE.BufferGeometry;
  foreArm: THREE.BufferGeometry;
  wristCuff: THREE.BufferGeometry;
  hand: THREE.BufferGeometry;
  handFingers: THREE.BufferGeometry;
  thumb: THREE.BufferGeometry;
  thigh: THREE.BufferGeometry;
  kneeJoint: THREE.BufferGeometry;
  shin: THREE.BufferGeometry;
  puttee: THREE.BufferGeometry;
  bootAnkle: THREE.BufferGeometry;
  bootFoot: THREE.BufferGeometry;
  bootHeel: THREE.BufferGeometry;
  bootSole: THREE.BufferGeometry;
  // Role gear
  medicDisc: THREE.BufferGeometry;
  crossBarH: THREE.BufferGeometry;
  crossBarV: THREE.BufferGeometry;
  medicSatchel: THREE.BufferGeometry;
  armband: THREE.BufferGeometry;
  // Detailed weapons (AK-47, AWP, MG 42, M1911)
  stockBody: THREE.BufferGeometry;
  akStock: THREE.BufferGeometry;
  akBananaMag: THREE.BufferGeometry;
  awpChassis: THREE.BufferGeometry;
  buttPlate: THREE.BufferGeometry;
  foreWood: THREE.BufferGeometry;
  barrelBand: THREE.BufferGeometry;
  rifleBarrel: THREE.BufferGeometry;
  rifleReceiver: THREE.BufferGeometry;
  rifleBolt: THREE.BufferGeometry;
  boltKnob: THREE.BufferGeometry;
  boxMag: THREE.BufferGeometry;
  sightBlock: THREE.BufferGeometry;
  bayonetLug: THREE.BufferGeometry;
  bayonetBlade: THREE.BufferGeometry;
  // LMG (MG 42)
  mgReceiver: THREE.BufferGeometry;
  mgBarrel: THREE.BufferGeometry;
  mgShroud: THREE.BufferGeometry;
  mgRing: THREE.BufferGeometry;
  mgDrum: THREE.BufferGeometry;
  mgHandle: THREE.BufferGeometry;
  mgBipod: THREE.BufferGeometry;
  flashHider: THREE.BufferGeometry;
  // Sniper (AWP)
  sniperBarrel: THREE.BufferGeometry;
  muzzleBrake: THREE.BufferGeometry;
  scopeTube: THREE.BufferGeometry;
  scopeBell: THREE.BufferGeometry;
  scopeOcular: THREE.BufferGeometry;
  scopeTurret: THREE.BufferGeometry;
  scopeRing: THREE.BufferGeometry;
  scopeLens: THREE.BufferGeometry;
  // Pistol (M1911) & Knife
  pistolSlide: THREE.BufferGeometry;
  pistolFrame: THREE.BufferGeometry;
  pistolGrip: THREE.BufferGeometry;
  pistolTriggerGuard: THREE.BufferGeometry;
  knifeHandle: THREE.BufferGeometry;
  knifeGuard: THREE.BufferGeometry;
  knifeBlade: THREE.BufferGeometry;
  dispose: () => void;
}

export function createSoldierSharedGeos(): SoldierSharedGeos {
  const all: THREE.BufferGeometry[] = [];
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    all.push(g);
    return g;
  };

  // Sculpted anatomical torso (athletic V-taper cylinder profile via LatheGeometry)
  const chestProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.145, 0.0),
    new THREE.Vector2(0.165, 0.14),
    new THREE.Vector2(0.195, 0.3),
    new THREE.Vector2(0.185, 0.38),
    new THREE.Vector2(0.095, 0.42),
    new THREE.Vector2(0.0, 0.42),
  ];
  const chestGeo = track(new THREE.LatheGeometry(chestProfile, 14));
  chestGeo.scale(1.04, 1.0, 0.66);

  // Sculpted anatomical thigh & shin profiles (muscular upper taper, slimmer knee/ankle)
  const thighProfile = [
    new THREE.Vector2(0.0, -0.215),
    new THREE.Vector2(0.056, -0.21),
    new THREE.Vector2(0.062, -0.11),
    new THREE.Vector2(0.075, 0.02),
    new THREE.Vector2(0.083, 0.13),
    new THREE.Vector2(0.076, 0.21),
    new THREE.Vector2(0.0, 0.215),
  ];
  const thighGeo = track(new THREE.LatheGeometry(thighProfile, 12));
  thighGeo.scale(1.0, 1.0, 1.05);

  const shinProfile = [
    new THREE.Vector2(0.0, -0.21),
    new THREE.Vector2(0.044, -0.205),
    new THREE.Vector2(0.05, -0.1),
    new THREE.Vector2(0.064, 0.06),
    new THREE.Vector2(0.06, 0.15),
    new THREE.Vector2(0.054, 0.2),
    new THREE.Vector2(0.0, 0.205),
  ];
  const shinGeo = track(new THREE.LatheGeometry(shinProfile, 12));
  shinGeo.scale(1.0, 1.0, 1.06);

  // Classic MG42 Bakelite/wood buttstock profile
  const stockShape = new THREE.Shape();
  stockShape.moveTo(0, -0.025);
  stockShape.lineTo(0.26, -0.015);
  stockShape.lineTo(0.29, 0.03);
  stockShape.lineTo(0.12, 0.035);
  stockShape.lineTo(0, 0.055);
  stockShape.lineTo(-0.27, 0.032);
  stockShape.lineTo(-0.27, -0.09);
  stockShape.lineTo(-0.02, -0.035);
  stockShape.closePath();
  const stockBody = track(
    new THREE.ExtrudeGeometry(stockShape, {
      depth: 0.04,
      bevelEnabled: true,
      bevelThickness: 0.007,
      bevelSize: 0.005,
      bevelSegments: 2,
    }),
  );
  stockBody.translate(0, 0, -0.02);
  stockBody.rotateY(-Math.PI / 2);

  // Iconic AK-47 drooped laminated-wood fixed buttstock
  const akStockShape = new THREE.Shape();
  akStockShape.moveTo(0, 0.05);
  akStockShape.lineTo(-0.255, 0.002);
  akStockShape.lineTo(-0.26, -0.11);
  akStockShape.lineTo(-0.04, -0.042);
  akStockShape.lineTo(0, -0.008);
  akStockShape.closePath();
  const akStock = track(
    new THREE.ExtrudeGeometry(akStockShape, {
      depth: 0.036,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.004,
      bevelSegments: 2,
    }),
  );
  akStock.translate(0, 0, -0.018);
  akStock.rotateY(-Math.PI / 2);

  // Iconic AK-47 forward-sweeping 30-round "banana" magazine
  const akMagShape = new THREE.Shape();
  akMagShape.moveTo(-0.024, 0.0);
  akMagShape.quadraticCurveTo(0.018, -0.085, 0.078, -0.155);
  akMagShape.lineTo(0.116, -0.132);
  akMagShape.quadraticCurveTo(0.055, -0.07, 0.024, 0.0);
  akMagShape.closePath();
  const akBananaMag = track(
    new THREE.ExtrudeGeometry(akMagShape, {
      depth: 0.026,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.002,
      bevelSegments: 1,
    }),
  );
  akBananaMag.translate(0, 0, -0.013);
  akBananaMag.rotateY(-Math.PI / 2);

  // Iconic Accuracy International AWP OD-green thumbhole chassis with real cutout
  const awpShape = new THREE.Shape();
  awpShape.moveTo(-0.31, -0.09);
  awpShape.lineTo(-0.31, 0.045);
  awpShape.lineTo(-0.18, 0.052);
  awpShape.lineTo(-0.04, 0.035);
  awpShape.lineTo(0.56, 0.036);
  awpShape.lineTo(0.58, -0.005);
  awpShape.lineTo(0.12, -0.01);
  awpShape.lineTo(0.02, -0.025);
  awpShape.lineTo(-0.03, -0.105);
  awpShape.lineTo(-0.09, -0.105);
  awpShape.lineTo(-0.11, -0.042);
  awpShape.lineTo(-0.22, -0.075);
  awpShape.closePath();
  const thumbHole = new THREE.Path();
  thumbHole.moveTo(-0.2, -0.025);
  thumbHole.lineTo(-0.085, -0.015);
  thumbHole.lineTo(-0.095, 0.02);
  thumbHole.lineTo(-0.2, 0.018);
  thumbHole.closePath();
  awpShape.holes.push(thumbHole);
  const awpChassis = track(
    new THREE.ExtrudeGeometry(awpShape, {
      depth: 0.044,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.004,
      bevelSegments: 2,
    }),
  );
  awpChassis.translate(0, 0, -0.022);
  awpChassis.rotateY(-Math.PI / 2);

  // Sculpted blade shape
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0, -0.015);
  bladeShape.lineTo(0.19, -0.012);
  bladeShape.lineTo(0.245, 0.004);
  bladeShape.lineTo(0.19, 0.015);
  bladeShape.lineTo(0, 0.015);
  bladeShape.closePath();
  const knifeBlade = track(
    new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.005,
      bevelEnabled: true,
      bevelThickness: 0.002,
      bevelSize: 0.001,
      bevelSegments: 1,
    }),
  );
  knifeBlade.translate(0, 0, -0.0025);
  knifeBlade.rotateY(-Math.PI / 2);

  return {
    chest: chestGeo,
    waist: track(new THREE.CylinderGeometry(0.145, 0.138, 0.16, 12)),
    tunicSkirt: track(new THREE.CylinderGeometry(0.142, 0.175, 0.18, 12)),
    collar: track(new THREE.CylinderGeometry(0.068, 0.088, 0.065, 12)),
    shoulderPad: track(new THREE.SphereGeometry(0.072, 10, 8)),
    epaulette: track(new THREE.BoxGeometry(0.092, 0.016, 0.046)),
    lapel: track(new THREE.BoxGeometry(0.048, 0.085, 0.018)),
    pocket: track(new THREE.BoxGeometry(0.082, 0.072, 0.022)),
    placket: track(new THREE.BoxGeometry(0.028, 0.36, 0.016)),
    pelvis: track(new THREE.CapsuleGeometry(0.105, 0.11, 6, 10)),
    pack: track(new THREE.BoxGeometry(0.27, 0.31, 0.125)),
    bedroll: track(new THREE.CylinderGeometry(0.052, 0.052, 0.31, 10)),
    strap: track(new THREE.BoxGeometry(0.044, 0.44, 0.022)),
    belt: track(new THREE.CylinderGeometry(0.152, 0.155, 0.052, 14)),
    buckle: track(new THREE.BoxGeometry(0.055, 0.05, 0.02)),
    pouch: track(new THREE.BoxGeometry(0.085, 0.095, 0.058)),
    canteen: track(new THREE.CylinderGeometry(0.062, 0.058, 0.055, 10)),

    // Realistic head silhouette
    head: track(new THREE.SphereGeometry(0.108, 14, 12)),
    jaw: track(new THREE.CapsuleGeometry(0.068, 0.06, 6, 10)),
    nose: track(new THREE.ConeGeometry(0.017, 0.046, 6)),
    ear: track(new THREE.SphereGeometry(0.022, 6, 6)),
    brow: track(new THREE.BoxGeometry(0.11, 0.016, 0.032)),
    eye: track(new THREE.SphereGeometry(0.011, 6, 6)),
    neck: track(new THREE.CylinderGeometry(0.048, 0.056, 0.105, 10)),

    // Iconic WW2 helmets
    brodieDome: track(new THREE.SphereGeometry(0.126, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5)),
    brodieBrim: track(new THREE.CylinderGeometry(0.205, 0.228, 0.018, 20)),
    brodieBand: track(new THREE.TorusGeometry(0.128, 0.01, 6, 18)),
    stahlDome: track(new THREE.SphereGeometry(0.126, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58)),
    stahlSkirt: track(new THREE.CylinderGeometry(0.125, 0.172, 0.105, 18, 1, true)),
    helmetInnerRim: track(new THREE.TorusGeometry(0.132, 0.008, 6, 18)),
    chinStrap: track(new THREE.TorusGeometry(0.092, 0.008, 5, 14, Math.PI)),

    // Lean anatomical limbs
    upperArm: track(new THREE.CapsuleGeometry(0.052, 0.19, 6, 10)),
    elbowJoint: track(new THREE.SphereGeometry(0.046, 8, 8)),
    foreArm: track(new THREE.CapsuleGeometry(0.042, 0.185, 6, 10)),
    wristCuff: track(new THREE.CylinderGeometry(0.043, 0.039, 0.03, 10)),
    hand: track(new THREE.BoxGeometry(0.054, 0.088, 0.042)),
    handFingers: track(new THREE.BoxGeometry(0.058, 0.036, 0.042)),
    thumb: track(new THREE.CapsuleGeometry(0.012, 0.03, 4, 6)),
    thigh: thighGeo,
    kneeJoint: track(new THREE.SphereGeometry(0.06, 8, 8)),
    shin: shinGeo,
    puttee: track(new THREE.CylinderGeometry(0.056, 0.048, 0.14, 10)),
    bootAnkle: track(new THREE.CylinderGeometry(0.05, 0.054, 0.085, 10)),
    bootFoot: track(new THREE.CapsuleGeometry(0.048, 0.13, 6, 8)),
    bootHeel: track(new THREE.BoxGeometry(0.088, 0.038, 0.085)),
    bootSole: track(new THREE.BoxGeometry(0.098, 0.018, 0.235)),

    // Medic insignias & satchel
    medicDisc: track(new THREE.CylinderGeometry(0.058, 0.058, 0.012, 14)),
    crossBarH: track(new THREE.BoxGeometry(0.078, 0.022, 0.016)),
    crossBarV: track(new THREE.BoxGeometry(0.022, 0.078, 0.016)),
    medicSatchel: track(new THREE.BoxGeometry(0.22, 0.2, 0.115)),
    armband: track(new THREE.CylinderGeometry(0.058, 0.056, 0.085, 12)),

    // Detailed Rifle / AK-47 / AWP parts
    stockBody,
    akStock,
    akBananaMag,
    awpChassis,
    buttPlate: track(new THREE.BoxGeometry(0.046, 0.132, 0.018)),
    foreWood: track(new THREE.BoxGeometry(0.042, 0.044, 0.24)),
    barrelBand: track(new THREE.BoxGeometry(0.048, 0.058, 0.026)),
    rifleBarrel: track(new THREE.CylinderGeometry(0.01, 0.013, 0.56, 10)),
    rifleReceiver: track(new THREE.BoxGeometry(0.042, 0.062, 0.26)),
    rifleBolt: track(new THREE.CylinderGeometry(0.008, 0.008, 0.075, 8)),
    boltKnob: track(new THREE.SphereGeometry(0.016, 8, 8)),
    boxMag: track(new THREE.BoxGeometry(0.032, 0.088, 0.088)),
    sightBlock: track(new THREE.BoxGeometry(0.026, 0.036, 0.046)),
    bayonetLug: track(new THREE.BoxGeometry(0.022, 0.028, 0.05)),
    bayonetBlade: track(new THREE.BoxGeometry(0.008, 0.022, 0.24)),

    // Heavy LMG (MG 42) parts
    mgReceiver: track(new THREE.BoxGeometry(0.076, 0.096, 0.36)),
    mgBarrel: track(new THREE.CylinderGeometry(0.014, 0.018, 0.72, 10)),
    mgShroud: track(new THREE.BoxGeometry(0.056, 0.062, 0.48)),
    mgRing: track(new THREE.TorusGeometry(0.036, 0.0045, 6, 12)),
    mgDrum: track(new THREE.CylinderGeometry(0.088, 0.088, 0.064, 16)),
    mgHandle: track(new THREE.CylinderGeometry(0.011, 0.011, 0.14, 8)),
    mgBipod: track(new THREE.CylinderGeometry(0.008, 0.007, 0.31, 6)),
    flashHider: track(new THREE.CylinderGeometry(0.026, 0.014, 0.095, 10)),

    // Sniper (AWP) parts
    sniperBarrel: track(new THREE.CylinderGeometry(0.0125, 0.0165, 0.86, 12)),
    muzzleBrake: track(new THREE.BoxGeometry(0.034, 0.034, 0.088)),
    scopeTube: track(new THREE.CylinderGeometry(0.021, 0.021, 0.32, 12)),
    scopeBell: track(new THREE.CylinderGeometry(0.034, 0.021, 0.105, 12)),
    scopeOcular: track(new THREE.CylinderGeometry(0.027, 0.021, 0.075, 12)),
    scopeTurret: track(new THREE.CylinderGeometry(0.013, 0.013, 0.032, 10)),
    scopeRing: track(new THREE.CylinderGeometry(0.029, 0.029, 0.026, 10)),
    scopeLens: track(new THREE.CircleGeometry(0.03, 14)),

    // Pistol (M1911) & Knife
    pistolSlide: track(new THREE.BoxGeometry(0.033, 0.042, 0.21)),
    pistolFrame: track(new THREE.BoxGeometry(0.03, 0.028, 0.195)),
    pistolGrip: track(new THREE.BoxGeometry(0.03, 0.112, 0.048)),
    pistolTriggerGuard: track(new THREE.TorusGeometry(0.021, 0.0042, 6, 10)),
    knifeHandle: track(new THREE.CylinderGeometry(0.018, 0.016, 0.115, 10)),
    knifeGuard: track(new THREE.BoxGeometry(0.068, 0.014, 0.016)),
    knifeBlade,

    dispose: () => {
      for (const g of all) g.dispose();
    },
  };
}

function buildDetailedPrimary(
  role: InfantryRoleId,
  palette: SoldierMaterialPalette,
  geos: SoldierSharedGeos,
): {
  group: THREE.Group;
  boltHandle?: THREE.Group;
  magGroup?: THREE.Group;
  topCover?: THREE.Group;
  muzzleZ: number;
  muzzleY: number;
} {
  const group = new THREE.Group();
  let boltHandle: THREE.Group | undefined;

  if (role === 'mg') {
    // Real-reference MG 42: Bakelite stock, stamped receiver, square perforated shroud, left-side Gurttrommel drum, brass belt, hinged top cover, right-side charging handle, muzzle booster & bipod
    const stock = new THREE.Mesh(geos.stockBody, palette.bakelite);
    stock.position.set(0, -0.005, -0.02);
    stock.scale.set(1.2, 1.05, 0.94);
    group.add(stock);

    const butt = new THREE.Mesh(geos.buttPlate, palette.rubber);
    butt.scale.set(1.18, 1.02, 1.1);
    butt.position.set(0, -0.03, -0.295);
    group.add(butt);

    const recv = new THREE.Mesh(geos.mgReceiver, palette.rifle);
    recv.position.set(0, 0.045, 0.21);
    group.add(recv);

    // Hinged top feed cover pivoted at rear edge so it opens authentically on reload
    const coverPivot = new THREE.Group();
    coverPivot.position.set(0, 0.088, 0.05);
    const topCoverMesh = new THREE.Mesh(geos.mgShroud, palette.rifleDark);
    topCoverMesh.scale.set(1.22, 0.34, 0.45);
    topCoverMesh.position.set(0, 0.01, 0.16);
    coverPivot.add(topCoverMesh);
    const rSight = new THREE.Mesh(geos.sightBlock, palette.rifleDark);
    rSight.position.set(0, 0.027, 0.06);
    coverPivot.add(rSight);
    group.add(coverPivot);

    const pistolGrip = new THREE.Mesh(geos.pistolGrip, palette.bakelite);
    pistolGrip.rotation.x = -0.28;
    pistolGrip.position.set(0, -0.045, 0.075);
    group.add(pistolGrip);

    // Square stamped cooling shroud with cooling slot ribs
    const shroud = new THREE.Mesh(geos.mgShroud, palette.rifleDark);
    shroud.position.set(0, 0.052, 0.62);
    group.add(shroud);
    for (let z = 0.43; z <= 0.8; z += 0.062) {
      const slot = new THREE.Mesh(geos.barrelBand, palette.rubber);
      slot.scale.set(1.22, 0.56, 0.65);
      slot.position.set(0, 0.052, z);
      group.add(slot);
    }
    // Right-side barrel-change latch door (-X in weapon space -> +X right side in FPS)
    const latch = new THREE.Mesh(geos.boxMag, palette.rifle);
    latch.scale.set(0.32, 0.52, 1.1);
    latch.position.set(-0.032, 0.052, 0.48);
    group.add(latch);

    // Right-side charging handle (-X in weapon space -> +X right side in FPS)
    boltHandle = new THREE.Group();
    boltHandle.position.set(-0.034, 0.052, 0.18);
    const mgShaft = new THREE.Mesh(geos.rifleBolt, palette.bladeSteel);
    mgShaft.rotation.z = Math.PI * 0.48;
    mgShaft.scale.set(0.95, 0.68, 0.95);
    mgShaft.position.set(-0.022, 0, 0);
    boltHandle.add(mgShaft);
    const mgKnob = new THREE.Mesh(geos.boltKnob, palette.rubber);
    mgKnob.scale.setScalar(0.85);
    mgKnob.position.set(-0.042, 0, 0);
    boltHandle.add(mgKnob);
    group.add(boltHandle);

    const barrel = new THREE.Mesh(geos.mgBarrel, palette.rifle);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.052, 0.66);
    group.add(barrel);

    // Flared recoil muzzle booster cone
    const booster = new THREE.Mesh(geos.flashHider, palette.rifleDark);
    booster.rotation.x = Math.PI / 2;
    booster.position.set(0, 0.052, 0.99);
    group.add(booster);

    // Left-mounted 50-rd Gurttrommel drum + visible brass linked ammo belt (+X -> -X left side in FPS)
    const magGroup = new THREE.Group();
    const drum = new THREE.Mesh(geos.mgDrum, palette.rifleDark);
    drum.rotation.z = Math.PI / 2;
    drum.position.set(0.088, 0.048, 0.27);
    magGroup.add(drum);
    const beltLip = new THREE.Mesh(geos.boxMag, palette.brass);
    beltLip.scale.set(0.88, 0.34, 0.72);
    beltLip.position.set(0.045, 0.062, 0.27);
    magGroup.add(beltLip);
    group.add(magGroup);

    // Carrying handle
    const handle = new THREE.Mesh(geos.mgHandle, palette.woodDark);
    handle.rotation.z = Math.PI / 2;
    handle.position.set(0, 0.132, 0.36);
    group.add(handle);

    const fSight = new THREE.Mesh(geos.sightBlock, palette.rifleDark);
    fSight.scale.set(0.55, 1.35, 0.55);
    fSight.position.set(0, 0.095, 0.87);
    group.add(fSight);

    // Front-mounted folding MG42 skeletal bipod
    for (const bx of [-0.044, 0.044]) {
      const bp = new THREE.Mesh(geos.mgBipod, palette.rifleDark);
      bp.rotation.x = -0.35;
      bp.rotation.z = bx * 5.2;
      bp.position.set(bx, -0.095, 0.8);
      group.add(bp);
    }

    return { group, boltHandle, magGroup, topCover: coverPivot, muzzleZ: 1.05, muzzleY: 0.052 };
  }

  if (role === 'sniper') {
    // Real-reference Accuracy International AWP (OD-green thumbhole chassis, cheek riser, fluted barrel, 2-port rectangular brake, bipod, Schmidt & Bender scope)
    const chassis = new THREE.Mesh(geos.awpChassis, palette.awpGreen);
    chassis.position.set(0, 0.008, 0.02);
    group.add(chassis);

    // Thick rubber buttpad + adjustable cheek riser
    const butt = new THREE.Mesh(geos.buttPlate, palette.rubber);
    butt.position.set(0, -0.015, -0.3);
    butt.scale.set(1.05, 1.05, 1.35);
    group.add(butt);
    const cheek = new THREE.Mesh(geos.sightBlock, palette.rubber);
    cheek.scale.set(1.65, 0.65, 2.8);
    cheek.position.set(0, 0.068, -0.17);
    group.add(cheek);

    // Aluminum receiver core & Picatinny top rail
    const recv = new THREE.Mesh(geos.rifleReceiver, palette.rifleDark);
    recv.scale.set(1.08, 0.78, 0.96);
    recv.position.set(0, 0.056, 0.16);
    group.add(recv);
    const rail = new THREE.Mesh(geos.barrelBand, palette.rifle);
    rail.scale.set(0.68, 0.25, 9.2);
    rail.position.set(0, 0.082, 0.18);
    group.add(rail);

    // Detachable black steel box magazine wrapped in its own group for reload animation
    const magGroup = new THREE.Group();
    const mag = new THREE.Mesh(geos.boxMag, palette.rifleDark);
    mag.scale.set(0.95, 0.95, 1.02);
    mag.position.set(0, -0.018, 0.175);
    magGroup.add(mag);
    group.add(magGroup);

    // Oversized tactical bolt handle + knob on right side (-X -> +X right side in FPS)
    boltHandle = new THREE.Group();
    boltHandle.position.set(-0.022, 0.056, 0.115);
    const boltShaft = new THREE.Mesh(geos.rifleBolt, palette.rifleDark);
    boltShaft.rotation.z = Math.PI * 0.34;
    boltShaft.position.set(-0.034, -0.012, 0);
    boltHandle.add(boltShaft);
    const knob = new THREE.Mesh(geos.boltKnob, palette.rubber);
    knob.scale.setScalar(1.18);
    knob.position.set(-0.06, -0.032, 0);
    boltHandle.add(knob);
    group.add(boltHandle);

    // Heavy free-floating matte-black barrel + aggressive 2-port rectangular brake
    const barrel = new THREE.Mesh(geos.sniperBarrel, palette.rifleDark);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.058, 0.65);
    group.add(barrel);
    const brake = new THREE.Mesh(geos.muzzleBrake, palette.rifle);
    brake.position.set(0, 0.058, 1.08);
    group.add(brake);

    // Deployed front Parker-Hale style bipod (looks awesome when sniper lies prone in menu!)
    for (const bx of [-0.055, 0.055]) {
      const bp = new THREE.Mesh(geos.mgBipod, palette.rifleDark);
      bp.scale.set(1.0, 0.88, 1.0);
      bp.rotation.x = 0.25;
      bp.rotation.z = bx * 5.8;
      bp.position.set(bx, -0.105, 0.56);
      group.add(bp);
      const foot = new THREE.Mesh(geos.sightBlock, palette.rubber);
      foot.scale.set(1.1, 0.35, 0.9);
      foot.position.set(bx * 1.95, -0.225, 0.59);
      group.add(foot);
    }

    // Schmidt & Bender PM II style scope with sunshade bell, turrets & glossy lens
    const scope = new THREE.Mesh(geos.scopeTube, palette.rifleDark);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.132, 0.18);
    group.add(scope);
    const bell = new THREE.Mesh(geos.scopeBell, palette.rifleDark);
    bell.rotation.x = Math.PI / 2;
    bell.position.set(0, 0.132, 0.37);
    group.add(bell);
    const ocular = new THREE.Mesh(geos.scopeOcular, palette.rifleDark);
    ocular.rotation.x = -Math.PI / 2;
    ocular.position.set(0, 0.132, 0.0);
    group.add(ocular);

    const turretTop = new THREE.Mesh(geos.scopeTurret, palette.brass);
    turretTop.position.set(0, 0.16, 0.18);
    group.add(turretTop);
    const turretSide = new THREE.Mesh(geos.scopeTurret, palette.brass);
    turretSide.rotation.z = Math.PI / 2;
    turretSide.position.set(0.028, 0.132, 0.18);
    group.add(turretSide);
    const turretLeft = new THREE.Mesh(geos.scopeTurret, palette.rifle);
    turretLeft.rotation.z = Math.PI / 2;
    turretLeft.position.set(-0.026, 0.132, 0.18);
    group.add(turretLeft);

    const lensF = new THREE.Mesh(geos.scopeLens, palette.opticGlass);
    lensF.position.set(0, 0.132, 0.425);
    group.add(lensF);
    const lensB = new THREE.Mesh(geos.scopeLens, palette.opticGlass);
    lensB.rotation.y = Math.PI;
    lensB.scale.setScalar(0.8);
    lensB.position.set(0, 0.132, -0.039);
    group.add(lensB);

    for (const rz of [0.09, 0.27]) {
      const ring = new THREE.Mesh(geos.scopeRing, palette.rifle);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, 0.132, rz);
      group.add(ring);
      const base = new THREE.Mesh(geos.sightBlock, palette.rifleDark);
      base.scale.set(0.88, 1.38, 0.55);
      base.position.set(0, 0.096, rz);
      group.add(base);
    }

    return { group, boltHandle, magGroup, muzzleZ: 1.13, muzzleY: 0.058 };
  }

  // Real-reference AK-47 / AKM (drooped wood stock, Bakelite grip, curved banana mag, upper gas tube + cover, angled gas block, cleaning rod, slanted brake)
  const stock = new THREE.Mesh(geos.akStock, palette.wood);
  stock.position.set(0, 0.008, -0.02);
  group.add(stock);

  const butt = new THREE.Mesh(geos.buttPlate, palette.rifleDark);
  butt.scale.set(0.95, 0.9, 0.85);
  butt.position.set(0, -0.044, -0.28);
  group.add(butt);

  const grip = new THREE.Mesh(geos.pistolGrip, palette.bakelite);
  grip.rotation.x = -0.34;
  grip.position.set(0, -0.048, 0.03);
  group.add(grip);

  const guard = new THREE.Mesh(geos.pistolTriggerGuard, palette.rifleDark);
  guard.rotation.y = Math.PI / 2;
  guard.position.set(0, -0.006, 0.09);
  group.add(guard);

  const recv = new THREE.Mesh(geos.rifleReceiver, palette.rifle);
  recv.position.set(0, 0.036, 0.125);
  group.add(recv);

  // Curved stamped dust cover + right-side selector lever (-X -> +X right side in FPS)
  const dustCover = new THREE.Mesh(geos.rifleBarrel, palette.rifleDark);
  dustCover.rotation.x = Math.PI / 2;
  dustCover.scale.set(1.65, 0.42, 1.65);
  dustCover.position.set(0, 0.068, 0.12);
  group.add(dustCover);
  const selector = new THREE.Mesh(geos.bayonetBlade, palette.rifleDark);
  selector.scale.set(0.45, 0.65, 0.42);
  selector.position.set(-0.024, 0.038, 0.095);
  selector.rotation.x = -0.14;
  group.add(selector);

  // Distinct forward-curved 30-round Bakelite "banana" magazine wrapped in reload group
  const magGroup = new THREE.Group();
  magGroup.position.set(0, 0.004, 0.185);
  const bananaMag = new THREE.Mesh(geos.akBananaMag, palette.bakelite);
  magGroup.add(bananaMag);
  group.add(magGroup);

  // Lower laminated wood handguard + upper gas cover over gas tube
  const lowerWood = new THREE.Mesh(geos.foreWood, palette.wood);
  lowerWood.position.set(0, 0.025, 0.37);
  group.add(lowerWood);
  const upperWood = new THREE.Mesh(geos.foreWood, palette.woodDark);
  upperWood.scale.set(0.86, 0.72, 0.76);
  upperWood.position.set(0, 0.072, 0.365);
  group.add(upperWood);

  // Parallel gas tube + angled gas block
  const gasTube = new THREE.Mesh(geos.rifleBarrel, palette.rifleDark);
  gasTube.rotation.x = Math.PI / 2;
  gasTube.scale.set(0.92, 0.56, 0.92);
  gasTube.position.set(0, 0.072, 0.45);
  group.add(gasTube);
  const gasBlock = new THREE.Mesh(geos.sightBlock, palette.rifleDark);
  gasBlock.rotation.x = 0.25;
  gasBlock.scale.set(0.82, 1.48, 0.78);
  gasBlock.position.set(0, 0.056, 0.57);
  group.add(gasBlock);

  // Barrel + under-barrel cleaning rod
  const barrel = new THREE.Mesh(geos.rifleBarrel, palette.rifle);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.044, 0.54);
  group.add(barrel);
  const cleaningRod = new THREE.Mesh(geos.rifleBolt, palette.rifleDark);
  cleaningRod.rotation.x = Math.PI / 2;
  cleaningRod.scale.set(0.5, 4.4, 0.5);
  cleaningRod.position.set(0, 0.024, 0.57);
  group.add(cleaningRod);

  // Tangent rear leaf sight + hooded front sight tower
  const rSight = new THREE.Mesh(geos.sightBlock, palette.rifleDark);
  rSight.scale.set(1.05, 0.85, 1.25);
  rSight.position.set(0, 0.079, 0.255);
  group.add(rSight);
  const fSight = new THREE.Mesh(geos.sightBlock, palette.rifleDark);
  fSight.scale.set(0.75, 1.85, 0.65);
  fSight.position.set(0, 0.072, 0.745);
  group.add(fSight);

  // Slanted AKM muzzle brake
  const muzzle = new THREE.Mesh(geos.muzzleBrake, palette.rifleDark);
  muzzle.scale.set(0.56, 0.56, 0.56);
  muzzle.rotation.x = 0.22;
  muzzle.position.set(0, 0.044, 0.82);
  group.add(muzzle);

  // Right-side reciprocating charging handle knob (-X -> +X right side in FPS)
  boltHandle = new THREE.Group();
  boltHandle.position.set(-0.023, 0.052, 0.16);
  const bShaft = new THREE.Mesh(geos.rifleBolt, palette.bladeSteel);
  bShaft.rotation.z = Math.PI * 0.48;
  bShaft.scale.set(0.95, 0.65, 0.95);
  bShaft.position.set(-0.024, 0, 0);
  boltHandle.add(bShaft);
  const bKnob = new THREE.Mesh(geos.boltKnob, palette.bladeSteel);
  bKnob.scale.setScalar(0.62);
  bKnob.position.set(-0.042, 0, 0);
  boltHandle.add(bKnob);
  group.add(boltHandle);

  return { group, boltHandle, magGroup, muzzleZ: 0.86, muzzleY: 0.044 };
}

function buildDetailedPistolParts(palette: SoldierMaterialPalette, geos: SoldierSharedGeos): {
  group: THREE.Group;
  slideGroup: THREE.Group;
  magGroup: THREE.Group;
} {
  // Real-reference M1911: contoured slide w/ rear vertical serrations, brass barrel hood, 18° wood grip panels, removable mag, rounded trigger guard, spur hammer & sights
  const g = new THREE.Group();
  const slideGroup = new THREE.Group();
  const slide = new THREE.Mesh(geos.pistolSlide, palette.rifle);
  slide.position.set(0, 0.046, 0.215);
  slideGroup.add(slide);
  // Ejection port brass chamber hood on right side (-X -> +X in FPS)
  const hood = new THREE.Mesh(geos.barrelBand, palette.brass);
  hood.scale.set(0.45, 0.28, 1.4);
  hood.position.set(-0.008, 0.062, 0.21);
  slideGroup.add(hood);
  // Rear vertical slide serrations
  for (let i = 0; i < 4; i++) {
    const ser = new THREE.Mesh(geos.barrelBand, palette.rifleDark);
    ser.scale.set(0.75, 0.56, 0.14);
    ser.position.set(0, 0.046, 0.132 + i * 0.011);
    slideGroup.add(ser);
  }
  // Front & rear iron sights ride on the slide
  const fSight = new THREE.Mesh(geos.sightBlock, palette.bladeSteel);
  fSight.scale.set(0.26, 0.42, 0.26);
  fSight.position.set(0, 0.072, 0.305);
  slideGroup.add(fSight);
  const rSight = new THREE.Mesh(geos.sightBlock, palette.rifleDark);
  rSight.scale.set(0.62, 0.42, 0.28);
  rSight.position.set(0, 0.072, 0.125);
  slideGroup.add(rSight);
  g.add(slideGroup);

  const frame = new THREE.Mesh(geos.pistolFrame, palette.rifleDark);
  frame.position.set(0, 0.018, 0.205);
  g.add(frame);
  // Steep 18-deg raked M1911 grip + walnut side panels
  const grip = new THREE.Mesh(geos.pistolGrip, palette.rifleDark);
  grip.rotation.x = -0.31;
  grip.position.set(0, -0.036, 0.136);
  g.add(grip);
  const panel = new THREE.Mesh(geos.pistolGrip, palette.wood);
  panel.scale.set(1.12, 0.84, 0.82);
  panel.rotation.x = -0.31;
  panel.position.set(0, -0.036, 0.136);
  g.add(panel);
  // Removable steel magazine + floorplate
  const magGroup = new THREE.Group();
  const magBody = new THREE.Mesh(geos.boxMag, palette.rifle);
  magBody.scale.set(0.68, 0.82, 0.62);
  magBody.rotation.x = -0.31;
  magBody.position.set(0, -0.044, 0.134);
  magGroup.add(magBody);
  const floorplate = new THREE.Mesh(geos.sightBlock, palette.rifleDark);
  floorplate.scale.set(0.75, 0.32, 0.92);
  floorplate.rotation.x = -0.31;
  floorplate.position.set(0, -0.088, 0.12);
  magGroup.add(floorplate);
  g.add(magGroup);
  // Spur hammer
  const hammer = new THREE.Mesh(geos.sightBlock, palette.bladeSteel);
  hammer.scale.set(0.32, 0.72, 0.42);
  hammer.rotation.x = 0.55;
  hammer.position.set(0, 0.052, 0.106);
  g.add(hammer);
  // Trigger guard bow & trigger
  const guard = new THREE.Mesh(geos.pistolTriggerGuard, palette.rifleDark);
  guard.rotation.y = Math.PI / 2;
  guard.position.set(0, -0.008, 0.195);
  g.add(guard);
  const trig = new THREE.Mesh(geos.sightBlock, palette.bladeSteel);
  trig.scale.set(0.2, 0.55, 0.18);
  trig.position.set(0, -0.002, 0.188);
  g.add(trig);
  return { group: g, slideGroup, magGroup };
}

function buildDetailedPistol(palette: SoldierMaterialPalette, geos: SoldierSharedGeos): THREE.Group {
  return buildDetailedPistolParts(palette, geos).group;
}

function buildDetailedKnife(palette: SoldierMaterialPalette, geos: SoldierSharedGeos): THREE.Group {
  const g = new THREE.Group();
  const handle = new THREE.Mesh(geos.knifeHandle, palette.leather);
  handle.rotation.x = Math.PI / 2;
  handle.position.set(0, 0.02, 0.14);
  g.add(handle);
  const pommel = new THREE.Mesh(geos.barrelBand, palette.brass);
  pommel.scale.set(0.75, 0.55, 0.6);
  pommel.position.set(0, 0.02, 0.08);
  g.add(pommel);
  const guard = new THREE.Mesh(geos.knifeGuard, palette.rifleDark);
  guard.position.set(0, 0.02, 0.2);
  g.add(guard);
  const blade = new THREE.Mesh(geos.knifeBlade, palette.bladeSteel);
  blade.position.set(0, 0.02, 0.205);
  g.add(blade);
  return g;
}

function buildDetailedMedkit(palette: SoldierMaterialPalette, geos: SoldierSharedGeos): THREE.Group {
  const g = new THREE.Group();
  const mBox = new THREE.Mesh(geos.medicSatchel, palette.medicWhite);
  mBox.scale.set(0.95, 0.72, 0.85);
  mBox.position.set(0, 0.03, 0.2);
  g.add(mBox);
  for (const sx of [-0.068, 0.068]) {
    const strap = new THREE.Mesh(geos.strap, palette.leather);
    strap.scale.set(0.45, 0.36, 4.6);
    strap.position.set(sx, 0.03, 0.2);
    g.add(strap);
  }
  const mH = new THREE.Mesh(geos.crossBarH, palette.medicRed);
  mH.position.set(0, 0.03, 0.253);
  g.add(mH);
  const mV = new THREE.Mesh(geos.crossBarV, palette.medicRed);
  mV.position.set(0, 0.03, 0.253);
  g.add(mV);
  return g;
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

  // 1) PELVIS (root articulated hip center)
  const pelvis = new THREE.Group();
  pelvis.name = 'joint_pelvis';
  const baseY = pose === 'sit' ? 0.58 : 0.94;
  pelvis.position.set(0, baseY, 0);
  root.add(pelvis);

  const pelvisMesh = new THREE.Mesh(geos.pelvis, palette.pants);
  pelvisMesh.rotation.z = Math.PI / 2;
  pelvisMesh.position.set(0, -0.01, 0);
  pelvis.add(pelvisMesh);

  // Tunic lower skirt flare over belt
  const skirt = new THREE.Mesh(geos.tunicSkirt, palette.tunic);
  skirt.position.set(0, 0.04, 0);
  skirt.scale.set(1.02, 0.95, 0.72);
  pelvis.add(skirt);

  // Waist belt + buckle + ammo pouches
  const belt = new THREE.Mesh(geos.belt, palette.webbing);
  belt.position.set(0, 0.1, 0);
  belt.scale.set(1.02, 1.0, 0.74);
  pelvis.add(belt);
  const buckle = new THREE.Mesh(geos.buckle, palette.brass);
  buckle.position.set(0, 0.1, 0.116);
  pelvis.add(buckle);

  if (role !== 'sniper') {
    for (const sx of [-1, 1]) {
      const pouch = new THREE.Mesh(geos.pouch, palette.webbing);
      pouch.position.set(sx * 0.11, 0.1, 0.118);
      pelvis.add(pouch);
    }
  }
  const canteen = new THREE.Mesh(geos.canteen, palette.webbing);
  canteen.rotation.z = Math.PI / 2;
  canteen.position.set(0.165, 0.06, -0.04);
  pelvis.add(canteen);

  // 2) LEGS: hip pivot -> thigh -> KNEE joint -> shin/puttee -> FOOT joint -> sculpted boot
  const buildLeg = (side: -1 | 1): { hip: THREE.Group; knee: THREE.Group; foot: THREE.Group } => {
    const hip = new THREE.Group();
    hip.name = side < 0 ? 'joint_left_hip' : 'joint_right_hip';
    hip.position.set(side * 0.095, -0.04, 0);
    pelvis.add(hip);

    const thighMesh = new THREE.Mesh(geos.thigh, palette.pants);
    thighMesh.position.set(0, -0.21, 0);
    hip.add(thighMesh);

    const knee = new THREE.Group();
    knee.name = side < 0 ? 'joint_left_knee' : 'joint_right_knee';
    knee.position.set(0, -0.43, 0);
    hip.add(knee);

    const kneeSphere = new THREE.Mesh(geos.kneeJoint, palette.pants);
    knee.add(kneeSphere);

    const shinMesh = new THREE.Mesh(geos.shin, palette.pants);
    shinMesh.position.set(0, -0.2, 0);
    knee.add(shinMesh);

    const puttee = new THREE.Mesh(geos.puttee, palette.webbing);
    puttee.position.set(0, -0.33, 0);
    knee.add(puttee);

    const foot = new THREE.Group();
    foot.name = side < 0 ? 'joint_left_foot' : 'joint_right_foot';
    foot.position.set(0, -0.42, 0);
    knee.add(foot);

    const ankle = new THREE.Mesh(geos.bootAnkle, palette.boot);
    ankle.position.set(0, 0.0, 0);
    foot.add(ankle);
    const bootFront = new THREE.Mesh(geos.bootFoot, palette.boot);
    bootFront.rotation.x = Math.PI / 2;
    bootFront.position.set(0, -0.015, 0.075);
    foot.add(bootFront);
    const heel = new THREE.Mesh(geos.bootHeel, palette.boot);
    heel.position.set(0, -0.032, -0.015);
    foot.add(heel);
    const sole = new THREE.Mesh(geos.bootSole, palette.rubber);
    sole.position.set(0, -0.052, 0.052);
    foot.add(sole);

    return { hip, knee, foot };
  };

  const leftLegSet = buildLeg(-1);
  const rightLegSet = buildLeg(1);

  // 3) CHEST / NECK-BASE (upper spine joint)
  const chest = new THREE.Group();
  chest.name = 'joint_chest';
  chest.position.set(0, 0.13, 0);
  pelvis.add(chest);

  const waist = new THREE.Mesh(geos.waist, palette.tunicDark);
  waist.position.set(0, 0.02, 0);
  waist.scale.set(1.0, 1.0, 0.72);
  chest.add(waist);

  const chestMesh = new THREE.Mesh(geos.chest, palette.tunic);
  chestMesh.position.set(0, 0.06, 0);
  if (role === 'sniper') chestMesh.scale.set(0.93, 1.0, 0.9);
  else if (role === 'mg') chestMesh.scale.set(1.08, 1.02, 1.06);
  chest.add(chestMesh);

  const collar = new THREE.Mesh(geos.collar, palette.tunicDark);
  collar.position.set(0, 0.47, 0);
  chest.add(collar);

  // Uniform tailoring: button placket, lapels, shoulder epaulettes & breast pockets
  const zFront = role === 'sniper' ? 0.112 : role === 'mg' ? 0.128 : 0.122;
  const placket = new THREE.Mesh(geos.placket, palette.tunicDark);
  placket.position.set(0, 0.255, zFront - 0.002);
  chest.add(placket);
  for (const by of [0.16, 0.26, 0.36]) {
    const btn = new THREE.Mesh(geos.boltKnob, palette.brass);
    btn.scale.setScalar(0.36);
    btn.position.set(0, by, zFront + 0.009);
    chest.add(btn);
  }
  for (const sx of [-1, 1]) {
    const lapel = new THREE.Mesh(geos.lapel, palette.tunicDark);
    lapel.position.set(sx * 0.052, 0.425, zFront - 0.02);
    lapel.rotation.set(-0.24, sx * 0.22, -sx * 0.42);
    chest.add(lapel);
    const ep = new THREE.Mesh(geos.epaulette, palette.tunicDark);
    ep.position.set(sx * 0.145, 0.452, 0);
    ep.rotation.z = -sx * 0.2;
    chest.add(ep);
    const pocket = new THREE.Mesh(geos.pocket, palette.tunicDark);
    pocket.position.set(sx * 0.088, 0.305, zFront - 0.004);
    chest.add(pocket);
    const pBtn = new THREE.Mesh(geos.boltKnob, palette.brass);
    pBtn.scale.setScalar(0.28);
    pBtn.position.set(sx * 0.088, 0.32, zFront + 0.009);
    chest.add(pBtn);
  }

  // Cross webbing straps on chest
  for (const sx of [-1, 1]) {
    const fStrap = new THREE.Mesh(geos.strap, palette.webbing);
    fStrap.position.set(sx * 0.088, 0.25, role === 'sniper' ? 0.108 : 0.118);
    fStrap.rotation.z = sx * 0.22;
    chest.add(fStrap);

    const bStrap = new THREE.Mesh(geos.strap, palette.webbing);
    bStrap.position.set(sx * 0.088, 0.25, role === 'sniper' ? -0.108 : -0.118);
    bStrap.rotation.z = -sx * 0.22;
    chest.add(bStrap);
  }

  // Role-specific back/side gear
  if (role === 'medic') {
    const satchel = new THREE.Mesh(geos.medicSatchel, palette.medicBag);
    satchel.position.set(0, 0.24, -0.175);
    chest.add(satchel);
    const backDisc = new THREE.Mesh(geos.medicDisc, palette.medicWhite);
    backDisc.rotation.x = Math.PI / 2;
    backDisc.position.set(0, 0.24, -0.236);
    chest.add(backDisc);
    const backH = new THREE.Mesh(geos.crossBarH, palette.medicRed);
    backH.position.set(0, 0.24, -0.243);
    chest.add(backH);
    const backV = new THREE.Mesh(geos.crossBarV, palette.medicRed);
    backV.position.set(0, 0.24, -0.243);
    chest.add(backV);
    const hipBag = new THREE.Mesh(geos.medicSatchel, palette.medicBag);
    hipBag.scale.set(0.58, 0.68, 0.7);
    hipBag.position.set(-0.2, 0.04, 0.01);
    pelvis.add(hipBag);
  } else if (role !== 'sniper') {
    const pack = new THREE.Mesh(geos.pack, palette.webbing);
    pack.position.set(0, 0.26, -0.175);
    chest.add(pack);
    const bedroll = new THREE.Mesh(geos.bedroll, palette.tunicDark);
    bedroll.rotation.z = Math.PI / 2;
    bedroll.position.set(0, 0.435, -0.175);
    chest.add(bedroll);
  }

  // 4) HEAD & NECK (realistic sculpted head + helmet)
  const head = new THREE.Group();
  head.name = 'joint_head';
  head.position.set(0, 0.5, 0);
  chest.add(head);

  const neckMesh = new THREE.Mesh(geos.neck, palette.skin);
  neckMesh.position.set(0, 0.01, 0);
  head.add(neckMesh);

  const skull = new THREE.Mesh(geos.head, palette.skin);
  skull.scale.set(0.95, 1.06, 1.02);
  skull.position.set(0, 0.12, 0.005);
  head.add(skull);

  const jaw = new THREE.Mesh(geos.jaw, palette.skin);
  jaw.scale.set(0.92, 0.85, 0.85);
  jaw.position.set(0, 0.072, 0.025);
  head.add(jaw);

  const nose = new THREE.Mesh(geos.nose, palette.skin);
  nose.rotation.x = Math.PI * 0.42;
  nose.position.set(0, 0.11, 0.112);
  head.add(nose);

  const brow = new THREE.Mesh(geos.brow, palette.hair);
  brow.position.set(0, 0.145, 0.098);
  head.add(brow);

  for (const sx of [-1, 1]) {
    const e = new THREE.Mesh(geos.eye, palette.boot);
    e.position.set(sx * 0.036, 0.126, 0.096);
    head.add(e);
    const ear = new THREE.Mesh(geos.ear, palette.skin);
    ear.position.set(sx * 0.102, 0.115, -0.005);
    head.add(ear);
  }

  if (uniform.helmetType === 'brodie') {
    const dome = new THREE.Mesh(geos.brodieDome, palette.helmet);
    dome.scale.set(1.06, 0.72, 1.12);
    dome.position.set(0, 0.155, -0.004);
    head.add(dome);
    const brim = new THREE.Mesh(geos.brodieBrim, palette.helmet);
    brim.position.set(0, 0.158, -0.004);
    brim.scale.set(1.0, 1.0, 1.08);
    head.add(brim);
    const band = new THREE.Mesh(geos.brodieBand, palette.webbing);
    band.rotation.x = Math.PI / 2;
    band.position.set(0, 0.165, -0.004);
    head.add(band);
    const liner = new THREE.Mesh(geos.helmetInnerRim, palette.leather);
    liner.rotation.x = Math.PI / 2;
    liner.scale.set(0.96, 1.02, 1.0);
    liner.position.set(0, 0.149, -0.004);
    head.add(liner);
  } else {
    const dome = new THREE.Mesh(geos.stahlDome, palette.helmet);
    dome.scale.set(1.03, 0.96, 1.1);
    dome.position.set(0, 0.152, -0.008);
    head.add(dome);
    const skirt = new THREE.Mesh(geos.stahlSkirt, palette.helmet);
    skirt.position.set(0, 0.116, -0.028);
    skirt.rotation.x = 0.2;
    head.add(skirt);
    const rim = new THREE.Mesh(geos.helmetInnerRim, palette.leather);
    rim.rotation.x = Math.PI / 2;
    rim.scale.set(0.97, 1.05, 1.0);
    rim.position.set(0, 0.132, -0.01);
    head.add(rim);
    for (const sx of [-1, 1]) {
      const rivet = new THREE.Mesh(geos.boltKnob, palette.rifleDark);
      rivet.scale.setScalar(0.32);
      rivet.position.set(sx * 0.126, 0.132, 0.02);
      head.add(rivet);
    }
  }

  const chinStrap = new THREE.Mesh(geos.chinStrap, palette.leather);
  chinStrap.rotation.x = Math.PI * 0.52;
  chinStrap.position.set(0, 0.105, 0.005);
  head.add(chinStrap);

  if (role === 'medic') {
    const hDisc = new THREE.Mesh(geos.medicDisc, palette.medicWhite);
    hDisc.scale.setScalar(0.82);
    hDisc.rotation.x = Math.PI / 2 - 0.32;
    hDisc.position.set(0, 0.215, 0.118);
    head.add(hDisc);
    const hH = new THREE.Mesh(geos.crossBarH, palette.medicRed);
    hH.scale.setScalar(0.82);
    hH.position.set(0, 0.217, 0.125);
    head.add(hH);
    const hV = new THREE.Mesh(geos.crossBarV, palette.medicRed);
    hV.scale.setScalar(0.82);
    hV.position.set(0, 0.217, 0.125);
    head.add(hV);
  }

  // 5) ARMS: SHOULDER -> upper arm -> ELBOW -> forearm -> HAND
  const buildArm = (
    side: -1 | 1,
  ): { shoulder: THREE.Group; elbow: THREE.Group; hand: THREE.Group } => {
    const shoulderX = role === 'mg' ? 0.235 : role === 'sniper' ? 0.205 : 0.218;
    const shoulder = new THREE.Group();
    shoulder.name = side < 0 ? 'joint_left_shoulder' : 'joint_right_shoulder';
    shoulder.position.set(side * shoulderX, 0.42, 0);
    chest.add(shoulder);

    const pad = new THREE.Mesh(geos.shoulderPad, palette.tunic);
    shoulder.add(pad);

    const ua = new THREE.Mesh(geos.upperArm, palette.tunic);
    ua.position.set(0, -0.145, 0);
    shoulder.add(ua);

    if (role === 'medic' && side < 0) {
      const band = new THREE.Mesh(geos.armband, palette.medicWhite);
      band.position.set(0, -0.13, 0);
      shoulder.add(band);
      const acH = new THREE.Mesh(geos.crossBarH, palette.medicRed);
      acH.scale.setScalar(0.65);
      acH.rotation.y = Math.PI / 2;
      acH.position.set(-0.06, -0.13, 0);
      shoulder.add(acH);
      const acV = new THREE.Mesh(geos.crossBarV, palette.medicRed);
      acV.scale.setScalar(0.65);
      acV.rotation.y = Math.PI / 2;
      acV.position.set(-0.06, -0.13, 0);
      shoulder.add(acV);
    }

    const elbow = new THREE.Group();
    elbow.name = side < 0 ? 'joint_left_elbow' : 'joint_right_elbow';
    elbow.position.set(0, -0.285, 0);
    shoulder.add(elbow);

    const eSphere = new THREE.Mesh(geos.elbowJoint, palette.tunicDark);
    elbow.add(eSphere);

    const fa = new THREE.Mesh(geos.foreArm, palette.tunic);
    fa.position.set(0, -0.135, 0);
    elbow.add(fa);

    const cuff = new THREE.Mesh(geos.wristCuff, palette.tunicDark);
    cuff.position.set(0, -0.255, 0);
    elbow.add(cuff);

    const hand = new THREE.Group();
    hand.name = side < 0 ? 'joint_left_hand' : 'joint_right_hand';
    hand.position.set(0, -0.285, 0);
    elbow.add(hand);

    const palm = new THREE.Mesh(geos.hand, palette.skin);
    palm.position.set(0, -0.025, 0.01);
    hand.add(palm);

    const fingers = new THREE.Mesh(geos.handFingers, palette.skin);
    fingers.position.set(0, -0.042, 0.032);
    fingers.rotation.x = 0.48;
    hand.add(fingers);

    const thumb = new THREE.Mesh(geos.thumb, palette.skin);
    thumb.rotation.z = -side * 0.48;
    thumb.position.set(-side * 0.032, -0.01, 0.025);
    hand.add(thumb);

    return { shoulder, elbow, hand };
  };

  const leftArmSet = buildArm(-1);
  const rightArmSet = buildArm(1);

  // 6) Weapons pivot attached to upper torso/chest so recoil & torso lean move gun naturally!
  const riflePivot = new THREE.Group();
  riflePivot.position.set(0.145, 0.24, 0.2);
  const muzzlePoint = new THREE.Object3D();
  riflePivot.add(muzzlePoint);

  const primaryGroup = new THREE.Group();
  const pistolGroup = buildDetailedPistol(palette, geos);
  const knifeGroup = buildDetailedKnife(palette, geos);
  const medkitGroup = buildDetailedMedkit(palette, geos);
  pistolGroup.visible = false;
  knifeGroup.visible = false;
  medkitGroup.visible = false;
  riflePivot.add(primaryGroup, pistolGroup, knifeGroup, medkitGroup);

  if (withRifle) {
    const built = buildDetailedPrimary(role, palette, geos);
    primaryGroup.add(built.group);
    muzzlePoint.position.set(0, 0.05, built.muzzleZ);
  }
  chest.add(riflePivot);

  const joints: SoldierJoints = {
    pelvis,
    chest,
    head,
    leftShoulder: leftArmSet.shoulder,
    rightShoulder: rightArmSet.shoulder,
    leftElbow: leftArmSet.elbow,
    rightElbow: rightArmSet.elbow,
    leftHand: leftArmSet.hand,
    rightHand: rightArmSet.hand,
    leftKnee: leftLegSet.knee,
    rightKnee: rightLegSet.knee,
    leftFoot: leftLegSet.foot,
    rightFoot: rightLegSet.foot,
  };

  const rig: SoldierRig = {
    root,
    body: pelvis,
    head,
    leftArm: leftArmSet.shoulder,
    rightArm: rightArmSet.shoulder,
    leftLeg: leftLegSet.hip,
    rightLeg: rightLegSet.hip,
    joints,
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

  // Apply clean initial rest pose
  if (pose === 'sit') {
    leftLegSet.hip.rotation.x = -Math.PI * 0.48;
    rightLegSet.hip.rotation.x = -Math.PI * 0.48;
    leftLegSet.knee.rotation.x = Math.PI * 0.52;
    rightLegSet.knee.rotation.x = Math.PI * 0.52;
    leftLegSet.foot.rotation.x = -0.04;
    rightLegSet.foot.rotation.x = -0.04;
    riflePivot.position.set(0.16, 0.14, 0.24);
    riflePivot.rotation.set(-0.78, 0.18, -0.08);
    leftArmSet.shoulder.rotation.set(-0.52, 0.35, 0.14);
    leftArmSet.elbow.rotation.set(-0.92, 0, 0);
    rightArmSet.shoulder.rotation.set(-0.48, -0.22, -0.1);
    rightArmSet.elbow.rotation.set(-0.88, 0, 0);
  } else {
    updateSoldierSkeleton(rig, {
      phase: 0,
      speedNorm: 0,
      sprint: false,
      aiming: true,
      recoil: 0,
      reloading: false,
      knifeSwing: 0,
      fallT: 0,
      idleTime: 0,
    });
  }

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

  return rig;
}

/* ---------------- Zero-Allocation Analytical 2-Bone Arm IK ---------------- */

const _ikDown = new THREE.Vector3(0, -1, 0);
const _ikToTarget = new THREE.Vector3();
const _ikDir = new THREE.Vector3();
const _ikBend = new THREE.Vector3();
const _ikUpperDir = new THREE.Vector3();
const _ikElbowPos = new THREE.Vector3();
const _ikForeDir = new THREE.Vector3();
const _ikForeLocal = new THREE.Vector3();
const _ikQUpper = new THREE.Quaternion();
const _ikQInv = new THREE.Quaternion();
const _ikQElbow = new THREE.Quaternion();
const _ikLeftTarget = new THREE.Vector3();
const _ikRightTarget = new THREE.Vector3();
const _ikLeftPole = new THREE.Vector3();
const _ikRightPole = new THREE.Vector3();

function solveArmIK(
  shoulder: THREE.Group,
  elbow: THREE.Group,
  hand: THREE.Group,
  targetInChest: THREE.Vector3,
  poleDir: THREE.Vector3,
  L1 = 0.285,
  L2 = 0.285,
): void {
  _ikToTarget.subVectors(targetInChest, shoulder.position);
  const rawDist = _ikToTarget.length();
  if (rawDist < 1e-4) return;
  const maxReach = L1 + L2 - 0.004;
  const minReach = Math.abs(L1 - L2) + 0.004;
  const d = Math.min(maxReach, Math.max(minReach, rawDist));
  _ikDir.copy(_ikToTarget).multiplyScalar(1 / rawDist);

  // Project pole vector perpendicular to shoulder->target direction
  _ikBend.copy(poleDir).addScaledVector(_ikDir, -poleDir.dot(_ikDir));
  if (_ikBend.lengthSq() < 1e-6) {
    _ikBend.set(shoulder.position.x < 0 ? -1 : 1, -0.5, 0).addScaledVector(_ikDir, -0.0);
  }
  _ikBend.normalize();

  const cosAlpha = Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)));
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

  _ikUpperDir.copy(_ikDir).multiplyScalar(cosAlpha).addScaledVector(_ikBend, sinAlpha).normalize();
  _ikElbowPos.copy(shoulder.position).addScaledVector(_ikUpperDir, L1);
  _ikForeDir.subVectors(targetInChest, _ikElbowPos);
  if (_ikForeDir.lengthSq() < 1e-6) return;
  _ikForeDir.normalize();

  _ikQUpper.setFromUnitVectors(_ikDown, _ikUpperDir);
  shoulder.quaternion.copy(_ikQUpper);

  _ikQInv.copy(_ikQUpper).invert();
  _ikForeLocal.copy(_ikForeDir).applyQuaternion(_ikQInv).normalize();
  _ikQElbow.setFromUnitVectors(_ikDown, _ikForeLocal);
  elbow.quaternion.copy(_ikQElbow);

  hand.rotation.set(0.18, 0, 0);
}

function weaponPointToChest(rig: SoldierRig, lx: number, ly: number, lz: number, out: THREE.Vector3): THREE.Vector3 {
  out.set(lx, ly, lz);
  out.applyEuler(rig.riflePivot.rotation);
  out.add(rig.riflePivot.position);
  return out;
}

/**
 * Smoothly animates all 12+ skeletal joints for walk, sprint, aim, shoot recoil,
 * reload, knife slash, idle breathing, prone sniper posture, and articulated death collapse.
 */
export function updateSoldierSkeleton(rig: SoldierRig, a: SoldierAnimParams): void {
  const j = rig.joints;

  // Articulated death fall / crumple
  if (a.fallT > 0.001) {
    const f = Math.min(1, a.fallT);
    const ease = 1 - Math.pow(1 - f, 3);
    j.pelvis.position.y = rig.baseY * (1 - ease * 0.84);
    j.pelvis.rotation.set(ease * 1.48, 0, ease * 0.18);
    j.chest.rotation.set(ease * 0.18, ease * 0.15, -ease * 0.22);
    j.head.rotation.set(-ease * 0.24, ease * 0.55, ease * 0.3);
    rig.leftLeg.rotation.x = -ease * 0.25;
    rig.rightLeg.rotation.x = ease * 0.12;
    j.leftKnee.rotation.x = ease * 0.65;
    j.rightKnee.rotation.x = ease * 0.28;
    j.leftFoot.rotation.x = ease * 0.3;
    j.rightFoot.rotation.x = ease * 0.2;
    j.leftShoulder.rotation.set(-ease * 0.3, 0, -ease * 0.95);
    j.leftElbow.rotation.set(-ease * 0.45, 0, 0);
    j.rightShoulder.rotation.set(-ease * 0.45, 0, ease * 0.88);
    j.rightElbow.rotation.set(-ease * 0.5, 0, 0);
    rig.riflePivot.rotation.set(ease * 0.6, ease * 0.4, ease * 0.3);
    return;
  }

  // Articulated prone sniper posture (lying flat on belly, elbows braced onto dirt via 2-bone IK gripping exact AWP chassis)
  const prone = Math.min(1, Math.max(0, a.prone ?? 0));
  if (prone > 0.01) {
    const breath = Math.sin(a.idleTime * 1.45) * 0.007;
    j.pelvis.position.set(0, 0.21 + breath * 0.5, -0.22);
    j.pelvis.rotation.set(1.52 * prone, 0, 0);
    j.chest.rotation.set(-0.36 * prone + breath * 0.6, 0, 0);
    j.head.rotation.set(-1.14 * prone - a.recoil * 0.04, 0.06, 0.04);
    rig.leftLeg.rotation.set(-0.08, 0, -0.16);
    rig.rightLeg.rotation.set(-0.04, 0, 0.18);
    j.leftKnee.rotation.set(0.18, 0, 0);
    j.rightKnee.rotation.set(0.12, 0, 0);
    j.leftFoot.rotation.set(0.55, 0, 0);
    j.rightFoot.rotation.set(0.52, 0, 0);

    // Horizontal AWP barrel with bipod feet resting cleanly near ground level (y ≈ 0.03)
    rig.riflePivot.position.set(0.095, 0.42, 0.145 - a.recoil * 0.035);
    rig.riflePivot.rotation.set(-1.16 - a.recoil * 0.06, 0, 0);

    // Exact AWP grip coordinates mapped into chest local space (positive Z poles push elbows down onto the dirt!)
    weaponPointToChest(rig, 0, -0.036, -0.035, _ikRightTarget);
    weaponPointToChest(rig, 0, -0.01, 0.25, _ikLeftTarget);
    _ikRightPole.set(0.78, -0.15, 0.65);
    _ikLeftPole.set(-0.78, -0.15, 0.65);
    solveArmIK(j.rightShoulder, j.rightElbow, j.rightHand, _ikRightTarget, _ikRightPole);
    solveArmIK(j.leftShoulder, j.leftElbow, j.leftHand, _ikLeftTarget, _ikLeftPole);
    return;
  }

  const move = Math.min(1.5, Math.max(0, a.speedNorm));
  const moveClamp = Math.min(1, move);
  const s = Math.sin(a.phase);
  const c = Math.cos(a.phase);
  const doubleS = Math.abs(s);
  const crouch = Math.min(1, Math.max(0, a.crouch ?? 0));
  const peek = Math.min(1, Math.max(0, a.peek ?? 0));
  const healing = Math.min(1, Math.max(0, a.healing ?? 0));
  // Effective vertical drop: peeking raises the soldier onto the fire-step above the parapet
  const effCrouch = Math.max(0, crouch - peek * 0.52);

  // Pelvis bounce, lateral sway & crouch drop
  const bob = doubleS * (a.sprint ? 0.068 : 0.036) * moveClamp * (1 - effCrouch * 0.65);
  const breath = Math.sin(a.idleTime * 1.85) * 0.008;
  const crouchDrop = effCrouch * 0.34;
  j.pelvis.position.set(0, rig.baseY - crouchDrop + bob + breath * (1 - moveClamp * 0.6), 0);
  j.pelvis.rotation.set(effCrouch * 0.08, s * 0.08 * moveClamp * (1 - effCrouch * 0.5), c * 0.028 * moveClamp);

  // Positive chest Y twist brings the left shoulder slightly forward (natural right-handed bladed rifle stance)
  const useMedkit = healing > 0.12 || rig.medkitGroup.visible;
  const aimTwist = rig.pistolGroup.visible ? 0.08 : rig.role === 'mg' ? 0.3 : 0.32;
  const coverLean = effCrouch * 0.28 + peek * 0.14 + healing * 0.22;
  const leanX = (a.sprint ? 0.24 : 0.07) * moveClamp + (a.aiming ? 0.04 : 0) + coverLean - a.recoil * 0.09;
  const twistY = -s * 0.11 * moveClamp * (1 - effCrouch * 0.5) + (a.aiming ? aimTwist : 0.14) * (useMedkit ? 0.15 : 1);
  j.chest.rotation.set(leanX + breath * 1.4, twistY, -c * 0.022 * moveClamp);

  // Head counter-stabilization, cheek weld & downward gaze when healing
  const headDown = healing > 0.05 ? healing * 0.32 : 0;
  j.head.rotation.set(
    -leanX * 0.65 + (a.aiming ? 0.06 : Math.sin(a.idleTime * 0.9) * 0.025) - a.recoil * 0.05 + headDown,
    -twistY * 0.88,
    a.aiming && !useMedkit ? -0.07 : 0,
  );

  // Legs: hip stride blended cleanly with kneeling/crouching behind trench cover
  const strideAmp = (a.sprint ? 0.72 : 0.48) * (1 - effCrouch * 0.58);
  const lHip = s * strideAmp * moveClamp - effCrouch * 0.82;
  const rHip = -s * strideAmp * moveClamp - effCrouch * 0.68;
  rig.leftLeg.rotation.set(lHip, 0, 0);
  rig.rightLeg.rotation.set(rHip, 0, 0);

  const lKneeBase = effCrouch * 1.16;
  const rKneeBase = effCrouch * 0.98;
  j.leftKnee.rotation.x = Math.max(lKneeBase, (0.08 + Math.max(0, -s) * (a.sprint ? 1.05 : 0.68)) * moveClamp + 0.04 + lKneeBase * 0.75);
  j.rightKnee.rotation.x = Math.max(rKneeBase, (0.08 + Math.max(0, s) * (a.sprint ? 1.05 : 0.68)) * moveClamp + 0.04 + rKneeBase * 0.75);
  j.leftFoot.rotation.x = (-lHip * 0.42 - j.leftKnee.rotation.x * 0.32) * Math.max(moveClamp, effCrouch);
  j.rightFoot.rotation.x = (-rHip * 0.42 - j.rightKnee.rotation.x * 0.32) * Math.max(moveClamp, effCrouch);

  // Arms & hands: exact 2-bone IK onto real weapon grips (knife slash keeps dynamic swing)
  const recoilKick = a.recoil * 0.2;
  if (a.knifeSwing > 0.01) {
    const slash = Math.sin(a.knifeSwing * Math.PI);
    j.rightShoulder.rotation.set(-1.1 - slash * 0.45, -0.3 + slash * 0.85, -0.2);
    j.rightElbow.rotation.set(-0.55 - slash * 0.35, 0, 0);
    j.rightHand.rotation.set(0, slash * 0.45, 0);
    j.leftShoulder.rotation.set(-0.45, 0.32, 0.16);
    j.leftElbow.rotation.set(-0.82, 0, 0);
    j.leftHand.rotation.set(0, 0, 0);
    rig.riflePivot.position.set(0.18, 0.26, 0.24);
    rig.riflePivot.rotation.set(-0.18, -0.05 + slash * 0.95, 0.22 * slash);
    return;
  }

  _ikRightPole.set(0.55, -0.75, -0.35);
  _ikLeftPole.set(-0.55, -0.75, -0.35);

  if (healing > 0.12) {
    const work = Math.sin(a.idleTime * 6.5) * 0.025 * healing;
    rig.riflePivot.position.set(0.0, 0.22 + work * 0.6, 0.18);
    rig.riflePivot.rotation.set(0.1 + work * 3.0, 0, 0);
    if (rig.medkitGroup.visible) {
      weaponPointToChest(rig, 0.112, 0.03, 0.2, _ikRightTarget);
      weaponPointToChest(rig, -0.112, 0.03, 0.2, _ikLeftTarget);
    } else {
      _ikRightTarget.set(0.09, 0.24 + work, 0.36);
      _ikLeftTarget.set(-0.09, 0.24 - work, 0.36);
    }
    solveArmIK(j.rightShoulder, j.rightElbow, j.rightHand, _ikRightTarget, _ikRightPole);
    solveArmIK(j.leftShoulder, j.leftElbow, j.leftHand, _ikLeftTarget, _ikLeftPole);
    return;
  }

  // Position weapon pivot cleanly for each slot & state
  if (rig.medkitGroup.visible) {
    rig.riflePivot.position.set(0.0, 0.24, 0.16);
    rig.riflePivot.rotation.set(0.08, -0.04, 0);
    weaponPointToChest(rig, 0.112, 0.03, 0.2, _ikRightTarget);
    weaponPointToChest(rig, -0.112, 0.03, 0.2, _ikLeftTarget);
  } else if (rig.pistolGroup.visible) {
    rig.riflePivot.position.set(0.11, 0.315 - recoilKick * 0.05, 0.26 - recoilKick * 0.16);
    rig.riflePivot.rotation.set(-recoilKick * 0.45, -0.08, 0);
    weaponPointToChest(rig, 0, -0.04, 0.132, _ikRightTarget);
    weaponPointToChest(rig, -0.028, -0.044, 0.138, _ikLeftTarget);
  } else if (a.sprint && moveClamp > 0.4) {
    rig.riflePivot.position.set(0.11, 0.23, 0.14);
    rig.riflePivot.rotation.set(0.06 + s * 0.04, -0.68, -0.16);
    if (rig.role === 'mg') {
      weaponPointToChest(rig, 0, -0.048, 0.072, _ikRightTarget);
      weaponPointToChest(rig, -0.032, 0.015, 0.34, _ikLeftTarget);
    } else if (rig.role === 'sniper') {
      weaponPointToChest(rig, 0, -0.036, -0.035, _ikRightTarget);
      weaponPointToChest(rig, 0, -0.008, 0.3, _ikLeftTarget);
    } else {
      weaponPointToChest(rig, 0, -0.052, 0.028, _ikRightTarget);
      weaponPointToChest(rig, 0, 0.012, 0.31, _ikLeftTarget);
    }
  } else if (effCrouch > 0.55 && !a.aiming) {
    // Low tucked rifle pose while sheltering behind trench parapet
    rig.riflePivot.position.set(0.115, 0.22, 0.15);
    rig.riflePivot.rotation.set(0.24, -0.52, -0.18);
    if (rig.role === 'mg') {
      weaponPointToChest(rig, 0, -0.048, 0.072, _ikRightTarget);
      weaponPointToChest(rig, -0.032, 0.015, 0.34, _ikLeftTarget);
    } else if (rig.role === 'sniper') {
      weaponPointToChest(rig, 0, -0.036, -0.035, _ikRightTarget);
      weaponPointToChest(rig, 0, -0.008, 0.3, _ikLeftTarget);
    } else {
      weaponPointToChest(rig, 0, -0.052, 0.028, _ikRightTarget);
      weaponPointToChest(rig, 0, 0.012, 0.31, _ikLeftTarget);
    }
  } else {
    // Natural combat / main-menu showcase hold (chest twistY cancels pivot rotY so muzzle aims straight forward!)
    const aimLift = (a.aiming ? -0.04 : 0.08) - peek * 0.04;
    if (rig.role === 'mg') {
      rig.riflePivot.position.set(0.145, 0.265 + peek * 0.05, 0.1 - recoilKick * 0.2);
      rig.riflePivot.rotation.set(aimLift - recoilKick * 0.38, -0.34, 0);
      weaponPointToChest(rig, 0, -0.048, 0.072, _ikRightTarget);
      if (a.reloading) {
        const bobMag = Math.sin(a.idleTime * 6) * 0.028;
        weaponPointToChest(rig, 0.068, -0.01 + bobMag, 0.27, _ikLeftTarget);
      } else {
        weaponPointToChest(rig, -0.032, 0.015, 0.36, _ikLeftTarget);
      }
    } else if (rig.role === 'sniper') {
      rig.riflePivot.position.set(0.125, 0.3 + peek * 0.05, 0.17 - recoilKick * 0.22);
      rig.riflePivot.rotation.set(aimLift - recoilKick * 0.45, -0.32, 0);
      weaponPointToChest(rig, 0, -0.036, -0.035, _ikRightTarget);
      if (a.reloading) {
        const bobMag = Math.sin(a.idleTime * 6) * 0.032;
        weaponPointToChest(rig, 0, -0.095 + bobMag, 0.175, _ikLeftTarget);
      } else {
        weaponPointToChest(rig, 0, -0.008, 0.3, _ikLeftTarget);
      }
    } else {
      rig.riflePivot.position.set(0.125, 0.3 + peek * 0.05, 0.17 - recoilKick * 0.22);
      rig.riflePivot.rotation.set(aimLift - recoilKick * 0.45, -0.32, 0);
      weaponPointToChest(rig, 0, -0.052, 0.028, _ikRightTarget);
      if (a.reloading) {
        const bobMag = Math.sin(a.idleTime * 6) * 0.034;
        weaponPointToChest(rig, 0, -0.125 + bobMag, 0.185, _ikLeftTarget);
      } else {
        weaponPointToChest(rig, 0, 0.012, 0.31, _ikLeftTarget);
      }
    }
  }

  solveArmIK(j.rightShoulder, j.rightElbow, j.rightHand, _ikRightTarget, _ikRightPole);
  solveArmIK(j.leftShoulder, j.leftElbow, j.leftHand, _ikLeftTarget, _ikLeftPole);
}

/* ---------------- First-Person Weapon Viewmodel ---------------- */

export function buildFirstPersonViewmodel(
  uniform: InfantryUniformSpec,
  role: InfantryRoleId,
): FirstPersonViewmodel {
  const palette = createSoldierPalette(uniform);
  const geos = createSoldierSharedGeos();

  const root = new THREE.Group();
  root.name = 'fp_viewmodel_root';

  const weaponAnchor = new THREE.Group();
  root.add(weaponAnchor);

  const builtPrimary = buildDetailedPrimary(role, palette, geos);
  const primaryGroup = builtPrimary.group;
  const builtPistol = buildDetailedPistolParts(palette, geos);
  const pistolGroup = builtPistol.group;
  const knifeGroup = buildDetailedKnife(palette, geos);
  const medkitGroup = buildDetailedMedkit(palette, geos);

  // Orient weapon barrels away from camera (-Z in Three.js camera space; weapon local -X becomes screen right +X)
  for (const grp of [primaryGroup, pistolGroup, knifeGroup, medkitGroup]) {
    grp.rotation.y = Math.PI;
    weaponAnchor.add(grp);
  }

  pistolGroup.visible = false;
  knifeGroup.visible = false;
  medkitGroup.visible = false;

  // Muzzle flash star positioned right at the true barrel tip
  const muzzleFlash = new THREE.Group();
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffd56a,
    transparent: true,
    opacity: 0.92,
    depthTest: false,
  });
  const flashGeo = new THREE.OctahedronGeometry(0.068, 0);
  const flashCore = new THREE.Mesh(flashGeo, flashMat);
  flashCore.scale.set(1.0, 1.0, 2.2);
  muzzleFlash.add(flashCore);
  muzzleFlash.position.set(0, builtPrimary.muzzleY, -builtPrimary.muzzleZ - 0.03);
  muzzleFlash.visible = false;
  weaponAnchor.add(muzzleFlash);

  // Articulated first-person forearms & gripping hands (pivot centered right at the palm grip point!)
  const fingersGeo = new THREE.BoxGeometry(0.062, 0.034, 0.044);
  const makeFpArm = (side: -1 | 1): THREE.Group => {
    const g = new THREE.Group();
    const palm = new THREE.Mesh(geos.hand, palette.skin);
    palm.scale.set(1.02, 0.92, 1.08);
    palm.position.set(0, -0.008, 0.008);
    g.add(palm);

    // Wrapped fingers curling across the weapon forend / pistol grip / mag
    const fingers = new THREE.Mesh(fingersGeo, palette.skin);
    fingers.position.set(-side * 0.012, 0.008, -0.022);
    fingers.rotation.x = 0.52;
    g.add(fingers);

    const thumb = new THREE.Mesh(geos.thumb, palette.skin);
    thumb.rotation.z = -side * 0.72;
    thumb.rotation.x = -0.25;
    thumb.position.set(-side * 0.034, 0.022, -0.005);
    g.add(thumb);

    const cuff = new THREE.Mesh(geos.wristCuff, palette.tunicDark);
    cuff.scale.set(1.12, 1.08, 1.12);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.set(0, -0.01, 0.056);
    g.add(cuff);

    const sleeve = new THREE.Mesh(geos.foreArm, palette.tunic);
    sleeve.scale.set(1.15, 1.5, 1.15);
    sleeve.rotation.x = Math.PI / 2;
    sleeve.position.set(0, -0.012, 0.215);
    g.add(sleeve);

    if (role === 'medic' && side < 0) {
      const band = new THREE.Mesh(geos.armband, palette.medicWhite);
      band.scale.set(1.04, 1.0, 1.04);
      band.rotation.x = Math.PI / 2;
      band.position.set(0, -0.012, 0.165);
      g.add(band);
      const red = new THREE.Mesh(geos.crossBarH, palette.medicRed);
      red.scale.setScalar(0.52);
      red.position.set(0, 0.048, 0.165);
      g.add(red);
      const redV = new THREE.Mesh(geos.crossBarV, palette.medicRed);
      redV.scale.setScalar(0.52);
      redV.rotation.y = Math.PI / 2;
      redV.position.set(0, 0.048, 0.165);
      g.add(redV);
    }
    return g;
  };

  // Accurate per-weapon hand grip poses (weapon local +Z flipped to -Z in weaponAnchor)
  const primaryLeftPos =
    role === 'mg'
      ? new THREE.Vector3(-0.048, 0.008, -0.44)
      : role === 'sniper'
        ? new THREE.Vector3(-0.012, -0.016, -0.37)
        : new THREE.Vector3(-0.012, -0.008, -0.365);
  const primaryLeftRot =
    role === 'mg'
      ? new THREE.Euler(0.18, -0.58, 0.42)
      : role === 'sniper'
        ? new THREE.Euler(0.24, -0.48, 0.34)
        : new THREE.Euler(0.22, -0.5, 0.36);

  const primaryRightPos =
    role === 'mg'
      ? new THREE.Vector3(0.014, -0.044, -0.072)
      : role === 'sniper'
        ? new THREE.Vector3(0.014, -0.032, -0.025)
        : new THREE.Vector3(0.012, -0.046, -0.028);
  const primaryRightRot = new THREE.Euler(0.26, 0.24, -0.14);

  const pistolLeftPos = new THREE.Vector3(-0.022, -0.044, -0.145);
  const pistolLeftRot = new THREE.Euler(0.2, -0.48, 0.32);
  const pistolRightPos = new THREE.Vector3(0.01, -0.036, -0.13);
  const pistolRightRot = new THREE.Euler(0.22, 0.18, -0.1);

  const leftArm = makeFpArm(-1);
  leftArm.position.copy(primaryLeftPos);
  leftArm.rotation.copy(primaryLeftRot);

  const rightArm = makeFpArm(1);
  rightArm.position.copy(primaryRightPos);
  rightArm.rotation.copy(primaryRightRot);

  weaponAnchor.add(leftArm, rightArm);

  // Render viewmodel neatly over world geometry with subtle near-plane placement
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.isMesh) {
      m.frustumCulled = false;
      m.castShadow = false;
      m.receiveShadow = false;
    }
  });

  const setSlot = (slot: InfantryWeaponSlot) => {
    primaryGroup.visible = slot === 'primary';
    pistolGroup.visible = slot === 'pistol';
    knifeGroup.visible = slot === 'knife';
    medkitGroup.visible = slot === 'medkit';

    if (slot === 'primary') {
      leftArm.visible = true;
      leftArm.position.copy(primaryLeftPos);
      leftArm.rotation.copy(primaryLeftRot);
      rightArm.position.copy(primaryRightPos);
      rightArm.rotation.copy(primaryRightRot);
      muzzleFlash.position.set(0, builtPrimary.muzzleY, -builtPrimary.muzzleZ - 0.03);
    } else if (slot === 'pistol') {
      leftArm.visible = true;
      leftArm.position.copy(pistolLeftPos);
      leftArm.rotation.copy(pistolLeftRot);
      rightArm.position.copy(pistolRightPos);
      rightArm.rotation.copy(pistolRightRot);
      muzzleFlash.position.set(0, 0.048, -0.34);
    } else if (slot === 'knife') {
      leftArm.visible = false;
      rightArm.position.set(0.012, 0.014, -0.125);
      rightArm.rotation.set(0.14, 0.22, -0.18);
    } else {
      leftArm.visible = true;
      leftArm.position.set(-0.088, -0.01, -0.18);
      leftArm.rotation.set(0.12, -0.28, 0.16);
      rightArm.position.set(0.088, -0.01, -0.18);
      rightArm.rotation.set(0.12, 0.28, -0.16);
    }
  };

  return {
    root,
    weaponAnchor,
    primaryGroup,
    pistolGroup,
    knifeGroup,
    medkitGroup,
    leftArm,
    rightArm,
    muzzleFlash,
    boltHandle: builtPrimary.boltHandle,
    primaryMag: builtPrimary.magGroup,
    topCover: builtPrimary.topCover,
    pistolMag: builtPistol.magGroup,
    pistolSlide: builtPistol.slideGroup,
    muzzleLocalY: builtPrimary.muzzleY,
    muzzleLocalZ: -builtPrimary.muzzleZ - 0.03,
    primaryLeftPos,
    primaryLeftRot,
    primaryRightPos,
    primaryRightRot,
    pistolLeftPos,
    pistolLeftRot,
    pistolRightPos,
    pistolRightRot,
    setSlot,
    setRoleVisibility: () => {},
    dispose: () => {
      fingersGeo.dispose();
      flashGeo.dispose();
      flashMat.dispose();
      geos.dispose();
      palette.dispose();
    },
  };
}

