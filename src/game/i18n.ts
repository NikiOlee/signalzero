export type Lang = 'ru' | 'en';

const STORAGE_KEY = 'signalzero.lang.v1';

const DICT: Record<Lang, Record<string, string>> = {
  ru: {
    gameTitle: 'SIGNAL ZERO',
    gameSub: 'ТАКТИЧЕСКИЙ БОЙ В ОКОПАХ 40 × 40',
    btnPlay: 'В БОЙ',
    btnBarracks: 'КАЗАРМА',
    btnLang: 'EN',
    hudKills: 'ФРАГИ',
    hudInfantryAmmo: 'ПАТРОНЫ',
    hudInfantryReloading: 'ПЕРЕЗАРЯДКА',
    hudInfantryReady: 'ГОТОВО',
    hudInfantryMelee: 'БЛИЖНИЙ БОЙ',
    hudInfantryControls: 'WASD — ход · Shift — бег · 1/2/3 — оружие · 4/E — аптечка · ЛКМ — огонь · ПКМ — прицел · R — перезарядка',
    msgInfantryTakeover: 'Подключение к следующему бойцу завершено',
    msgInfantryHealed: 'Аптечка использована · Вылечено бойцов: {n}',
    infRolePickTitle: 'ВЫБОР РОЛИ ПЕРЕД БОЕМ',
    infRolePickSub: 'Подберите класс для высадки на карте «Окопы» (40 × 40). Без таймера — бой до полного уничтожения команды.',
    infRolePickDeploy: 'В БОЙ',
    infRolePickBack: 'НАЗАД',
    infRoleStatArmor: 'БРОНЯ',
    infRoleStatSpeed: 'СКОРОСТЬ',
    infRoleStatFirepower: 'ОГНЕВАЯ МОЩЬ',
    infRoleStatMag: 'МАГАЗИН',
    infRoleGearLabel: 'СНАРЯЖЕНИЕ',
    roleSoldierName: 'Солдат',
    roleSoldierShort: 'СОЛДАТ',
    roleSoldierDesc: 'Универсальный боец дивизии в стандартной форме и с балансом брони и скорости.',
    roleMedicName: 'Медик',
    roleMedicShort: 'МЕДИК',
    roleMedicDesc: 'Особая форма с сумкой медика и крестом. Лечит раненых союзников вокруг себя по E / 4.',
    roleMgName: 'Пулемётчик',
    roleMgShort: 'ПУЛЕМЁТЧИК',
    roleMgDesc: 'Усиленная защита и тяжёлый ручной пулемёт с высокой скорострельностью и лентой на 100 патронов.',
    roleSniperName: 'Снайпер',
    roleSniperShort: 'СНАЙПЕР',
    roleSniperDesc: 'Облегчённая экипировка: меньше защиты, самый быстрый бег и дальнобойная оптика со сбросом при перезарядке.',
    weaponRifleWw2: 'Винтовка ВМВ',
    weaponHeavyMg: 'Тяжёлый пулемёт',
    weaponSniperRifle: 'Снайперская винтовка',
    weaponPistol: 'Пистолет',
    weaponKnife: 'Нож',
    weaponMedkit: 'Аптечка',
    barracksTitle: 'КАЗАРМА',
    barracksSub: 'ЛИЧНЫЙ СОСТАВ И ПОДРАЗДЕЛЕНИЯ',
    barracksUnitsLabel: 'ПОДРАЗДЕЛЕНИЯ',
    barracksExitBtn: 'ВЫХОД В МЕНЮ',
    barracksEquipped: 'АКТИВНО',
    barracksSelectBtn: 'ВЫБРАТЬ ОТРЯД',
    barracksEnemyLabel: 'ИСТОРИЧЕСКИЙ ПРОТИВНИК',
    barracksSoldierCount: 'В СТРОЮ',
    barracksUniformLabel: 'УНИФОРМА И СНАРЯЖЕНИЕ',
    barracksHint: 'ЛКМ + мышь — осмотреть казарму · Все 30 бойцов носят форму выбранного отряда',
    infUnitUkWw2Name: 'Британские бойцы Второй мировой войны',
    infUnitUkWw2Short: 'БРИТАНИЯ (1940)',
    infUnitUkWw2Desc: 'Линейная пехота Британского экспедиционного корпуса: стальные каски-тарелки Броди, суконная форма хаки, ремни P37 и винтовки Lee-Enfield.',
    infCountryUk: 'Великобритания',
    infCountryGer: 'Германия',
    infEraWw2: 'Вторая мировая война',
    infRoleLineInfantry: 'Линейная пехота',
    infEnemyWehrmachtName: 'Дивизии Вермахта (Германия)',
    infEnemyWehrmachtShort: 'ВЕРМАХТ',
    matchVictory: 'ПОБЕДА',
    matchDefeat: 'ПОРАЖЕНИЕ',
    matchEndSubWin: 'Вражеское подразделение полностью уничтожено.',
    matchEndSubLose: 'Все союзные бойцы выбыли из строя.',
    btnReplay: 'ЕЩЁ РАЗ',
    btnMenu: 'В МЕНЮ',
    btnResume: 'ПРОДОЛЖИТЬ',
    pauseTitle: 'ПАУЗА',
    statRemaining: 'ОСТАЛОСЬ В СТРОЮ',
    statKills: 'УБИЙСТВА',
    versionLabel: 'v{ver}',
  },
  en: {
    gameTitle: 'SIGNAL ZERO',
    gameSub: 'TACTICAL 40 × 40 TRENCH WARFARE',
    btnPlay: 'DEPLOY',
    btnBarracks: 'BARRACKS',
    btnLang: 'RU',
    hudKills: 'KILLS',
    hudInfantryAmmo: 'AMMO',
    hudInfantryReloading: 'RELOADING',
    hudInfantryReady: 'READY',
    hudInfantryMelee: 'MELEE',
    hudInfantryControls: 'WASD — move · Shift — sprint · 1/2/3 — weapon · 4/E — medkit · LMB — fire · RMB — aim · R — reload',
    msgInfantryTakeover: 'Linked to next allied soldier',
    msgInfantryHealed: 'Medkit used · Allies healed: {n}',
    infRolePickTitle: 'SELECT YOUR ROLE',
    infRolePickSub: 'Choose a class for the Trenches (40 × 40). No timer — fight until one side is eliminated.',
    infRolePickDeploy: 'DEPLOY',
    infRolePickBack: 'BACK',
    infRoleStatArmor: 'ARMOR',
    infRoleStatSpeed: 'SPEED',
    infRoleStatFirepower: 'FIREPOWER',
    infRoleStatMag: 'MAGAZINE',
    infRoleGearLabel: 'LOADOUT',
    roleSoldierName: 'Soldier',
    roleSoldierShort: 'SOLDIER',
    roleSoldierDesc: 'Standard division rifleman with balanced armor and mobility.',
    roleMedicName: 'Medic',
    roleMedicShort: 'MEDIC',
    roleMedicDesc: 'Custom medic uniform with satchel and red cross. Heals nearby allies with E / 4.',
    roleMgName: 'Machine Gunner',
    roleMgShort: 'GUNNER',
    roleMgDesc: 'Heavy protection and a rapid-fire 100-round light machine gun.',
    roleSniperName: 'Sniper',
    roleSniperShort: 'SNIPER',
    roleSniperDesc: 'Lightweight gear: lower armor, fastest sprint, and long-range optics that cycle between shots.',
    weaponRifleWw2: 'WWII Rifle',
    weaponHeavyMg: 'Heavy LMG',
    weaponSniperRifle: 'Sniper Rifle',
    weaponPistol: 'Pistol',
    weaponKnife: 'Knife',
    weaponMedkit: 'Medkit',
    barracksTitle: 'BARRACKS',
    barracksSub: 'SQUAD ROSTER & DIVISIONS',
    barracksUnitsLabel: 'UNITS',
    barracksExitBtn: 'BACK TO MENU',
    barracksEquipped: 'ACTIVE',
    barracksSelectBtn: 'SELECT UNIT',
    barracksEnemyLabel: 'HISTORICAL ENEMY',
    barracksSoldierCount: 'ON DUTY',
    barracksUniformLabel: 'UNIFORM & GEAR',
    barracksHint: 'Drag with mouse to orbit · All 30 soldiers wear the selected unit uniform',
    infUnitUkWw2Name: 'WWII British Soldiers',
    infUnitUkWw2Short: 'BRITAIN (1940)',
    infUnitUkWw2Desc: 'Line infantry of the British Expeditionary Force: steel Brodie helmets, khaki battledress, P37 webbing, and Lee-Enfield rifles.',
    infCountryUk: 'United Kingdom',
    infCountryGer: 'Germany',
    infEraWw2: 'World War II',
    infRoleLineInfantry: 'Line Infantry',
    infEnemyWehrmachtName: 'Wehrmacht Divisions (Germany)',
    infEnemyWehrmachtShort: 'WEHRMACHT',
    matchVictory: 'VICTORY',
    matchDefeat: 'DEFEAT',
    matchEndSubWin: 'The enemy unit has been completely eliminated.',
    matchEndSubLose: 'All allied soldiers have fallen.',
    btnReplay: 'PLAY AGAIN',
    btnMenu: 'MENU',
    btnResume: 'RESUME',
    pauseTitle: 'PAUSED',
    statRemaining: 'REMAINING',
    statKills: 'KILLS',
    versionLabel: 'v{ver}',
  },
};

let currentLang: Lang = 'ru';
try {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved === 'en' || saved === 'ru') currentLang = saved;
} catch {
  // ignore storage errors
}

export function getLang(): Lang {
  return currentLang;
}

export function setLang(lang: Lang): void {
  currentLang = lang;
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // ignore
  }
}

export function t(key: string, params?: Record<string, string | number>): string {
  const raw = DICT[currentLang][key] ?? DICT.ru[key] ?? key;
  if (!params) return raw;
  return raw.replace(/\{(\w+)\}/g, (_, k) => String(params[k] ?? ''));
}
