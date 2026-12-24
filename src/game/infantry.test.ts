import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_BARRACKS_UNIT_ID,
  getBarracksUnit,
  getBarracksUnits,
  getSelectedBarracksUnitId,
  resolveHistoricalEnemyUnit,
  setSelectedBarracksUnitId,
} from './infantry';

test('Barracks includes WWII British soldiers with valid uniform and Brodie helmet', () => {
  const units = getBarracksUnits();
  assert.ok(units.length >= 1, 'Expected at least one Barracks unit');
  const uk = getBarracksUnit('uk_ww2_infantry');
  assert.equal(uk.id, DEFAULT_BARRACKS_UNIT_ID);
  assert.equal(uk.uniform.helmetType, 'brodie');
  assert.equal(uk.eraCode, 'ww2');
  assert.ok(uk.historicalEnemyIds.includes('ger_ww2_wehrmacht'));
});

test('Historical enemy resolver pairs WWII British soldiers with WWII German Wehrmacht', () => {
  const enemy = resolveHistoricalEnemyUnit('uk_ww2_infantry', 0);
  assert.equal(enemy.id, 'ger_ww2_wehrmacht');
  assert.equal(enemy.uniform.helmetType, 'stahlhelm');
  assert.equal(enemy.eraCode, 'ww2');
  assert.equal(enemy.faction, 'axis');
});

test('Selected Barracks unit persists and rejects unknown IDs', () => {
  const origWindow = globalThis.window;
  const store = new Map<string, string>();
  (globalThis as unknown as { window: unknown }).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    },
    dispatchEvent: () => true,
  };
  try {
    assert.equal(getSelectedBarracksUnitId(), DEFAULT_BARRACKS_UNIT_ID);
    assert.equal(setSelectedBarracksUnitId('uk_ww2_infantry'), true);
    assert.equal(setSelectedBarracksUnitId('nonexistent_squad'), false);
    assert.equal(getSelectedBarracksUnitId(), DEFAULT_BARRACKS_UNIT_ID);
  } finally {
    (globalThis as unknown as { window: unknown }).window = origWindow;
  }
});

test('Infantry mode exposes 4 distinct roles with expected armor, speed, weapon, and medic kit tradeoffs', async () => {
  const { getInfantryRole, getInfantryRoles, pickRandomInfantryRole } = await import('./infantry');
  const roles = getInfantryRoles();
  assert.deepEqual(
    roles.map((r) => r.id),
    ['soldier', 'medic', 'mg', 'sniper'],
  );

  const soldier = getInfantryRole('soldier');
  const medic = getInfantryRole('medic');
  const mg = getInfantryRole('mg');
  const sniper = getInfantryRole('sniper');

  assert.equal(medic.hasMedkit, true);
  assert.equal(soldier.hasMedkit, false);
  assert.ok(mg.magSize >= 100 && mg.fireCd < soldier.fireCd, 'MG must have large mag and rapid fire');
  assert.ok(sniper.sprintSpeed > soldier.sprintSpeed, 'Sniper must run faster than soldier');
  assert.ok(sniper.damageTakenMult > soldier.damageTakenMult, 'Sniper must have lighter armor (higher damage taken)');
  assert.ok(sniper.adsFov < soldier.adsFov, 'Sniper must have deeper scope zoom');

  const seen = new Set<string>();
  for (let i = 0; i < 100; i++) {
    seen.add(pickRandomInfantryRole(() => i / 100));
  }
  assert.deepEqual([...seen].sort(), ['medic', 'mg', 'sniper', 'soldier']);
});
