import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { withEvTariffs, EV_TARIFF_CAVEAT } from '../src/ev.js';
import { compare } from '../src/calc.js';
import { loadValidated } from '../src/validate.js';

const economy7 = loadValidated(JSON.parse(readFileSync('data/tariffs-2026-11-02.json', 'utf8'))).dataset;

const evTariff = (id, day, night, standing, method = 'direct_debit_ebill') => ({
  ...economy7.tariffs.find((t) => t.intro_period_basis !== 'stated_fixed_term'),
  id,
  supplier: 'Example Energy',
  name: id,
  reverts_to: null,
  adjustments: [],
  rates: [{ payment_method: method, day_p_per_kwh: day, night_p_per_kwh: night, standing_p_per_day: standing }]
});

test('with no EV dataset, the Economy 7 dataset is used unchanged', () => {
  const { dataset, evIds, skipped } = withEvTariffs(economy7, null);
  assert.equal(dataset, economy7);
  assert.equal(evIds.size, 0);
  assert.deepEqual(skipped, []);
});

test('EV tariffs join the Economy 7 ranking and are identifiable', () => {
  const ev = { payment_methods: { direct_debit_ebill: 'Direct Debit (e-bill)' }, tariffs: [evTariff('cheap-ev', 30, 5, 10)] };
  const { dataset, evIds } = withEvTariffs(economy7, ev);
  assert.equal(dataset.tariffs.length, economy7.tariffs.length + 1);
  assert.deepEqual([...evIds], ['cheap-ev']);

  const usage = { annualDayKwh: 1280, annualNightKwh: 1920 };
  const { results } = compare(dataset, { usage, limit: 0 });
  assert.equal(results[0].id, 'cheap-ev', 'a cheaper EV tariff ranks first among the Economy 7 ones');
  assert.ok(results.some((r) => !evIds.has(r.id)), 'the Economy 7 tariffs are still ranked');
});

test('an EV tariff whose id is already an Economy 7 tariff is left out, not substituted', () => {
  const clash = economy7.tariffs[0].id;
  const { dataset, evIds, skipped } = withEvTariffs(economy7, { tariffs: [evTariff(clash, 1, 1, 1)] });
  assert.deepEqual(skipped, [clash]);
  assert.equal(evIds.size, 0);
  assert.equal(dataset.tariffs.filter((t) => t.id === clash).length, 1);
  assert.notEqual(dataset.tariffs.find((t) => t.id === clash).supplier, 'Example Energy');
});

test('the EV caveat says the hours can differ and the estimate assumes them', () => {
  assert.match(EV_TARIFF_CAVEAT, /hours can differ/);
  assert.match(EV_TARIFF_CAVEAT, /check the hours with the supplier/);
});
