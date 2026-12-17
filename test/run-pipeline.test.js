import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { tmpdir } from 'node:os';

import { publicationNames } from '../scripts/extract/publication.mjs';

/**
 * The driver is tested as a process because the bugs this file exists to
 * catch live in the seam, not the logic: whether what reaches disk matches
 * what the run concluded. The workflow's only permission to change published
 * tariffs is the presence of files under <out>/publish, so that is what is
 * asserted — including that nothing there would replace a published file.
 */

const out = () => mkdtempSync(join(tmpdir(), 'extract-'));

/**
 * The driver compares against whatever the pointers currently publish. These
 * tests must not depend on that: once a candidate built from these fixtures is
 * merged, the published dataset *is* the candidate, and a test reading the
 * live pointers would fail on the very pull request that publishes it. So the
 * driver runs in a workspace whose pointers name the 12/09/2026 baseline —
 * files that stay in data/ for good, since a published file is never
 * overwritten.
 */
const BASELINE = { 'latest.json': 'tariffs-2026-09-12.json', 'latest-standard.json': 'tariffs-standard-2026-09-12.json' };

function workspace() {
  const root = mkdtempSync(join(tmpdir(), 'extract-ws-'));
  for (const shared of ['scripts', 'src', 'test', 'package.json']) symlinkSync(resolve(shared), join(root, shared));
  mkdirSync(join(root, 'data'));
  mkdirSync(join(root, 'docs'));
  for (const [pointer, dataset] of Object.entries(BASELINE)) {
    copyFileSync(join('data', dataset), join(root, 'data', dataset));
    const current = JSON.parse(readFileSync(join('data', pointer), 'utf8'));
    writeFileSync(join(root, 'data', pointer), JSON.stringify({ ...current, dataset }, null, 2) + '\n');
  }
  copyFileSync('docs/RECONCILIATION-standard-2026-09-12.md', join(root, 'docs/RECONCILIATION-standard-2026-09-12.md'));
  copyFileSync('docs/source-rows-standard-2026-09-12.json', join(root, 'docs/source-rows-standard-2026-09-12.json'));
  return root;
}

function run(dir, extra = [], cwd = workspace()) {
  const stdout = execFileSync(process.execPath, ['scripts/extract/run-pipeline.mjs', '--out', dir, ...extra], { encoding: 'utf8', cwd });
  return { stdout, cwd, outcome: JSON.parse(readFileSync(join(dir, 'outcome.json'), 'utf8')) };
}

function filesUnder(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => relative(dir, join(e.parentPath ?? e.path, e.name)))
    .sort();
}

/** The shipped decisions file without the Gate 1 grouping decision. */
function identityOnlyFile() {
  const file = JSON.parse(readFileSync('scripts/extract/source-decisions.json', 'utf8'));
  file.decisions = file.decisions.filter((d) => d.kind === 'identity');
  const path = join(out(), 'decisions.json');
  writeFileSync(path, JSON.stringify(file));
  return path;
}

// --- the decided state: a clean Standard change ----------------------------

test('with the recorded decisions, the fixtures give a Standard change and no Economy 7 change', () => {
  const { outcome } = run(out());
  // The EV fixture's open questions (no decisions are recorded for it) make
  // the run as a whole "blocked"; that holds back only the EV table.
  assert.equal(outcome.outcome, 'blocked');
  assert.deepEqual(outcome.families.map((f) => [f.family, f.outcome]), [['economy7', 'unchanged'], ['standard', 'changed'], ['ev', 'blocked']]);
  assert.deepEqual(outcome.data_update_families, ['standard']);
  assert.deepEqual(outcome.review_only_families, ['ev']);
});

test('a correction to an already-published snapshot is published beside it, never over it', () => {
  // The fixture is the same 12/09/2026 snapshot the published Standard
  // dataset came from, so its dated name is taken.
  const dir = out();
  const { cwd } = run(dir);
  assert.deepEqual(filesUnder(join(dir, 'publish')), [
    'data/latest-standard.json',
    'data/tariffs-standard-2026-09-12-r2.json',
    'docs/PROVENANCE-standard-2026-09-12-r2.json',
    'docs/RECONCILIATION-standard-2026-09-12-r2.md',
    'docs/source-rows-standard-2026-09-12-r2.json'
  ]);
  for (const path of filesUnder(join(dir, 'publish'))) {
    if (path === 'data/latest.json' || path === 'data/latest-standard.json') continue;
    assert.ok(!existsSync(join(cwd, path)), `${path} already exists and must not be proposed over it`);
  }
  const pointer = JSON.parse(readFileSync(join(dir, 'publish/data/latest-standard.json'), 'utf8'));
  assert.equal(pointer.dataset, 'tariffs-standard-2026-09-12-r2.json');
});

test('the proposed pointer keeps everything else the published pointer says', () => {
  const dir = out();
  const { cwd } = run(dir);
  const proposed = JSON.parse(readFileSync(join(dir, 'publish/data/latest-standard.json'), 'utf8'));
  const current = JSON.parse(readFileSync(join(cwd, 'data/latest-standard.json'), 'utf8'));
  assert.deepEqual({ ...proposed, dataset: current.dataset }, current);
});

test('the published provenance carries the decisions and the source discrepancy permanently', () => {
  // Once merged, this file — not a review directory a later run overwrites —
  // is where the reasons behind the published data live.
  const dir = out();
  run(dir);
  const provenance = JSON.parse(readFileSync(join(dir, 'publish/docs/PROVENANCE-standard-2026-09-12-r2.json'), 'utf8'));
  assert.equal(provenance.published_as, 'data/tariffs-standard-2026-09-12-r2.json');
  assert.deepEqual(
    provenance.decisions_applied.map((d) => d.decision_id).sort(),
    ['standard-sse-1-year-home-keypad-10-5-identity', 'standard-sse-24hr-standard-rate-row-grouping']
  );
  const grouping = provenance.decisions_applied.find((d) => d.kind === 'grouping');
  assert.match(grouping.source_discrepancies[0].discrepancy, /2\.5%/);
  assert.equal(provenance.shared_slots.length, 1);
  assert.ok(provenance.field_provenance['sse-airtricity-standard-rate-24hr']);
  assert.ok(provenance.carry_forward_audit.length > 0);
});

test('no review-only material is published with a data change', () => {
  const dir = out();
  run(dir);
  assert.ok(!filesUnder(join(dir, 'publish')).some((f) => f.startsWith('docs/candidates/')));
});

test('publication names follow the convention the deployment tests enforce', () => {
  const standard = { stem: 'tariffs-standard', docsPrefix: 'standard-' };
  const economy7 = { stem: 'tariffs', docsPrefix: '' };
  assert.deepEqual(publicationNames(economy7, '2026-10-30', () => false), {
    suffix: '2026-10-30',
    dataset: 'data/tariffs-2026-10-30.json',
    reconciliation: 'docs/RECONCILIATION-2026-10-30.md',
    sourceRows: 'docs/source-rows-2026-10-30.json',
    provenance: 'docs/PROVENANCE-2026-10-30.json'
  });
  const taken = new Set(['data/tariffs-standard-2026-09-12.json', 'docs/RECONCILIATION-standard-2026-09-12-r2.md']);
  assert.equal(publicationNames(standard, '2026-09-12', (p) => taken.has(p)).suffix, '2026-09-12-r3');
  // A provenance record already published under a name also takes it.
  const provenanceTaken = new Set(['docs/PROVENANCE-standard-2026-09-12.json']);
  assert.equal(publicationNames(standard, '2026-09-12', (p) => provenanceTaken.has(p)).suffix, '2026-09-12-r2');
});

// --- the undecided state: blocked, nothing proposed ------------------------

test('without the Gate 1 decision the run is blocked and proposes no tariff data', () => {
  const dir = out();
  const { outcome } = run(dir, ['--decisions', identityOnlyFile()]);
  assert.equal(outcome.outcome, 'blocked');
  assert.deepEqual(outcome.data_update_families, []);
  assert.equal(existsSync(join(dir, 'publish')), false, 'a blocked run must leave nothing a reviewer could merge');
});

test('a blocked run still writes the review material a person needs', () => {
  const dir = out();
  run(dir, ['--decisions', identityOnlyFile()]);
  const files = readdirSync(dir);
  for (const name of ['outcome.json', 'summary.md']) assert.ok(files.includes(name), name);
  assert.ok(files.some((f) => f.startsWith('reconciliation-standard-')));
  assert.ok(files.some((f) => f.startsWith('provenance-standard-')));
  assert.match(readFileSync(join(dir, 'summary.md'), 'utf8'), /ambiguous_product_grouping/);
});

test('a blocked run reports the outcome on stdout without calling it an update', () => {
  const { stdout } = run(out(), ['--decisions', identityOnlyFile()]);
  assert.match(stdout, /no tariff data is proposed/);
  assert.doesNotMatch(stdout, /\bupdated\b/i);
});

// --- invariants ------------------------------------------------------------

test('the driver refuses to run without an output directory', () => {
  assert.throws(() => execFileSync(process.execPath, ['scripts/extract/run-pipeline.mjs'], { stdio: 'pipe' }));
});

test('the driver never writes to the published data or docs directories', () => {
  const cwd = workspace();
  const snapshot = (d) => filesUnder(join(cwd, d)).map((f) => [f, readFileSync(join(cwd, d, f), 'utf8')]);
  const before = [snapshot('data'), snapshot('docs')];
  run(out(), [], cwd);
  run(out(), ['--decisions', identityOnlyFile()], cwd);
  assert.deepEqual([snapshot('data'), snapshot('docs')], before);
});

test('the published dataset is read through its pointer, not a fixed name', () => {
  // Point Standard at a dataset identical to what this fixture produces: the
  // run must then find nothing to change.
  const first = out();
  const cwd = workspace();
  run(first, [], cwd);
  copyFileSync(join(first, 'publish/data/tariffs-standard-2026-09-12-r2.json'), join(cwd, 'data/tariffs-standard-2026-09-12-r2.json'));
  copyFileSync(join(first, 'publish/data/latest-standard.json'), join(cwd, 'data/latest-standard.json'));
  const { outcome } = run(out(), [], cwd);
  assert.equal(outcome.families.find((f) => f.family === 'standard').outcome, 'unchanged');
});

// --- manually uploaded PDFs (when the live site refuses the download) -------

/** Like run(), for runs that are expected to fail the workflow. */
function runToFailure(dir, extra = [], cwd = workspace()) {
  const result = spawnSync(process.execPath, ['scripts/extract/run-pipeline.mjs', '--out', dir, ...extra], { encoding: 'utf8', cwd });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr, outcome: JSON.parse(readFileSync(join(dir, 'outcome.json'), 'utf8')) };
}

test('a manual run with no uploaded PDFs fails, names the files it needs, and proposes nothing', () => {
  const dir = out();
  const uploads = mkdtempSync(join(tmpdir(), 'manual-'));
  const { status, stdout, outcome } = runToFailure(dir, ['--manual', uploads]);
  assert.equal(status, 1);
  assert.equal(outcome.outcome, 'source_unavailable');
  assert.deepEqual(outcome.data_update_families, []);
  for (const family of outcome.families) {
    assert.equal(family.outcome, 'source_unavailable');
    assert.match(family.reason, /^MANUAL_PDF_MISSING: No (economy7|standard|ev)\.pdf/);
  }
  assert.match(stdout, /economy7\.pdf, standard\.pdf, ev\.pdf/);
  assert.equal(existsSync(join(dir, 'publish')), false);
});

test('a manual run says which PDFs it did find when they are misnamed', () => {
  const uploads = mkdtempSync(join(tmpdir(), 'manual-'));
  writeFileSync(join(uploads, '13469.pdf'), '%PDF-1.7\n');
  const { outcome } = runToFailure(out(), ['--manual', uploads]);
  assert.match(outcome.families[0].reason, /found: 13469\.pdf/);
});

test('an uploaded file that is not a PDF is refused, not read', () => {
  const uploads = mkdtempSync(join(tmpdir(), 'manual-'));
  writeFileSync(join(uploads, 'economy7.pdf'), '<html>Just a moment...</html>');
  const { outcome } = runToFailure(out(), ['--manual', uploads]);
  const economy7 = outcome.families.find((f) => f.family === 'economy7');
  assert.equal(economy7.outcome, 'source_unavailable');
  assert.match(economy7.reason, /^NOT_A_PDF/);
  assert.deepEqual(outcome.data_update_families, []);
});

test('--live and --manual cannot be combined', () => {
  const result = spawnSync(process.execPath, ['scripts/extract/run-pipeline.mjs', '--out', out(), '--live', '--manual', 'manual-source'], { encoding: 'utf8' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /alternatives/);
});

test('a source dated before the published data is never proposed as an update', () => {
  // Publish a later Standard dataset than the 12/09/2026 fixture, as if an old
  // PDF had been uploaded after newer prices were already live.
  const cwd = workspace();
  const later = 'tariffs-standard-2026-11-16.json';
  copyFileSync(join('data', later), join(cwd, 'data', later));
  const pointer = JSON.parse(readFileSync(join(cwd, 'data/latest-standard.json'), 'utf8'));
  writeFileSync(join(cwd, 'data/latest-standard.json'), JSON.stringify({ ...pointer, dataset: later }, null, 2) + '\n');

  const dir = out();
  const { status, outcome } = runToFailure(dir, [], cwd);
  const standard = outcome.families.find((f) => f.family === 'standard');
  assert.equal(status, 1);
  assert.equal(standard.outcome, 'extraction_failed');
  assert.match(standard.reason, /^SOURCE_OLDER_THAN_PUBLISHED: The source is dated 2026-09-12, earlier than the published/);
  assert.deepEqual(outcome.data_update_families, []);
  assert.equal(existsSync(join(dir, 'publish')), false, 'nothing older than the published data may reach publish/');
});

// --- the EV table ------------------------------------------------------------
// Its fixture is built from the live EV page's rows (see
// test/fixtures/consumer-council/build-ev-fixture.mjs), not captured from the
// PDF. The workspace has no data/latest-ev.json: this is the EV table's first
// run, with every tariff new.

const EV_DECISIONS = [
  {
    id: 'ev-budget-bill-pay-ev-16-reverts-to',
    kind: 'reverts_to',
    family: 'ev',
    match: { supplier: 'Budget Energy', printed_tariff_name: 'Bill Pay EV 16% Discount', printed_payment_methods: ['direct_debit_ebill', 'direct_debit_postal', 'on_receipt_postal', 'on_receipt_ebill'] },
    decision: { reverts_to: null },
    evidence: { summary: 'Test decision: the EV table prints no Budget EV standard tariff.' },
    decided_by: 'test',
    reason: 'Not known; the ongoing cost stays unknown.'
  },
  {
    id: 'ev-firmus-keypad-ev-saver-reverts-to',
    kind: 'reverts_to',
    family: 'ev',
    match: { supplier: 'Firmus Energy', printed_tariff_name: 'Keypad EV Saver 7.5%', printed_payment_methods: ['prepayment'] },
    decision: { reverts_to: 'firmus-energy-keypad-ev-standard' },
    evidence: { summary: 'Test decision: the saver is a discount off the standard KeyPad EV rate.' },
    decided_by: 'test',
    reason: 'Reverts to the standard KeyPad EV tariff.'
  },
  {
    id: 'ev-share-ev-ebill-grouping',
    kind: 'grouping',
    family: 'ev',
    match: {
      supplier: 'Share Energy',
      printed_tariff_names: ['Share EV- Direct debit e-bill', 'Share EV- Pay on receipt of e-bill'],
      printed_payment_methods: ['direct_debit_ebill', 'on_receipt_ebill'],
      printed_rates: { day_p_per_kwh: 36.49, night_p_per_kwh: 17.19, standing_p_per_day: 13.33 }
    },
    decision: {
      products: [
        { printed_name: 'Share EV- Direct debit e-bill', payment_methods: ['direct_debit_ebill'] },
        { printed_name: 'Share EV- Pay on receipt of e-bill', payment_methods: ['on_receipt_ebill'] }
      ]
    },
    evidence: { summary: 'Test decision: each name states its own payment method.' },
    decided_by: 'test',
    reason: 'One name per payment method.'
  }
];

/** The shipped decisions plus EV ones, optionally altered. */
function withEvDecisions(alter = (d) => d) {
  const file = JSON.parse(readFileSync('scripts/extract/source-decisions.json', 'utf8'));
  file.decisions.push(...EV_DECISIONS.map((d) => alter(structuredClone(d))));
  const path = join(out(), 'decisions.json');
  writeFileSync(path, JSON.stringify(file));
  return path;
}

test('the EV table is read with nothing published to compare against, and its open questions block only the EV table', () => {
  const dir = out();
  const { outcome } = run(dir);
  const ev = outcome.families.find((f) => f.family === 'ev');
  assert.equal(ev.outcome, 'blocked');
  assert.equal(ev.comparison_date, '2026-12-17');
  const review = JSON.parse(readFileSync(join(dir, 'provenance-ev-2026-12-17.json'), 'utf8')).review_required;
  assert.deepEqual(
    review.map((r) => [r.reason, r.product_id ?? r.printed_tariff_cell]).sort(),
    [
      ['ambiguous_product_grouping', 'Share EV- Direct debit e-bill Share EV- Pay on receipt of e-bill'],
      ['tier2_missing_for_new_product', 'budget-energy-bill-pay-ev-16-discount'],
      ['tier2_missing_for_new_product', 'firmus-energy-keypad-ev-saver-7-5']
    ]
  );
  assert.ok(!filesUnder(join(dir, 'publish')).some((p) => p.includes('-ev')), 'a blocked EV table publishes nothing');
});

test('with its decisions recorded, the EV table is published as a first dataset with its own pointer', () => {
  const dir = out();
  const { outcome } = run(dir, ['--decisions', withEvDecisions()]);
  assert.deepEqual(outcome.families.map((f) => [f.family, f.outcome]), [['economy7', 'unchanged'], ['standard', 'changed'], ['ev', 'changed']]);
  assert.deepEqual(outcome.data_update_families, ['standard', 'ev']);
  const published = filesUnder(join(dir, 'publish')).filter((p) => p.includes('-ev') || p.includes('latest-ev'));
  assert.deepEqual(published, [
    'data/latest-ev.json',
    'data/tariffs-ev-2026-12-17.json',
    'docs/PROVENANCE-ev-2026-12-17.json',
    'docs/RECONCILIATION-ev-2026-12-17.md',
    'docs/source-rows-ev-2026-12-17.json'
  ]);

  const pointer = JSON.parse(readFileSync(join(dir, 'publish/data/latest-ev.json'), 'utf8'));
  assert.equal(pointer.dataset, 'tariffs-ev-2026-12-17.json');
  assert.match(pointer.comment, /EV tariff dataset/);

  const dataset = JSON.parse(readFileSync(join(dir, 'publish/data/tariffs-ev-2026-12-17.json'), 'utf8'));
  assert.equal(dataset.dataset.source, 'Consumer Council for Northern Ireland - EV Price Comparison Table');
  assert.match(dataset.dataset.source_url, /\/ev-price$/);
  assert.ok(dataset.tariffs.every((t) => t.meter_type === 'economy7'), 'EV tariffs are day/night tariffs');
  assert.equal(dataset.tariffs.length, 12, '11 printed rows, one of which names two tariffs');

  const byId = new Map(dataset.tariffs.map((t) => [t.id, t]));
  const saver = byId.get('firmus-energy-keypad-ev-saver-7-5');
  assert.equal(saver.intro_period_months, 12, '"for a 12 month fixed term" states the term');
  assert.equal(saver.reverts_to, 'firmus-energy-keypad-ev-standard');
  assert.equal(byId.get('budget-energy-bill-pay-ev-16-discount').reverts_to, null, 'recorded as not known, not guessed');
  assert.deepEqual(byId.get('share-energy-share-ev-direct-debit-e-bill').rates.map((r) => r.payment_method), ['direct_debit_ebill']);
  assert.deepEqual(byId.get('share-energy-share-ev-pay-on-receipt-of-e-bill').rates.map((r) => r.payment_method), ['on_receipt_ebill']);

  const provenance = JSON.parse(readFileSync(join(dir, 'publish/docs/PROVENANCE-ev-2026-12-17.json'), 'utf8'));
  assert.equal(provenance.field_provenance['firmus-energy-keypad-ev-saver-7-5'].reverts_to, 'human_decision');
  assert.deepEqual(provenance.decisions_applied.filter((d) => d.kind === 'reverts_to').map((d) => d.decision_id).sort(), [
    'ev-budget-bill-pay-ev-16-reverts-to',
    'ev-firmus-keypad-ev-saver-reverts-to'
  ]);
});

test('a recorded reverts_to naming a tariff the table does not price is not applied', () => {
  const dir = out();
  const decisions = withEvDecisions((d) => (d.kind === 'reverts_to' && d.match.supplier === 'Firmus Energy' ? { ...d, decision: { reverts_to: 'firmus-energy-no-such-tariff' } } : d));
  const { outcome } = run(dir, ['--decisions', decisions]);
  assert.equal(outcome.families.find((f) => f.family === 'ev').outcome, 'blocked');
  const provenance = JSON.parse(readFileSync(join(dir, 'provenance-ev-2026-12-17.json'), 'utf8'));
  const item = provenance.review_required.find((r) => r.reason === 'decision_not_applicable');
  assert.equal(item.product_id, 'firmus-energy-keypad-ev-saver-7-5');
  assert.equal(item.detail.problem, 'target_missing');
  assert.ok(!provenance.decisions_applied.some((d) => d.decision_id === 'ev-firmus-keypad-ev-saver-reverts-to'));
});
