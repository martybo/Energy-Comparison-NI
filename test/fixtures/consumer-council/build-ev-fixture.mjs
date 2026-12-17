/**
 * Builds test/fixtures/consumer-council/ev-text-items.json.
 *
 * Unlike the Economy 7 and Standard fixtures, this one is NOT captured from
 * the Council's PDF: it was built when the EV table was added (December 2026),
 * while the Council's site refused automated downloads, so the PDF itself
 * could not be fetched. It reproduces the rows the live EV landing page
 * printed for 17/12/2026, in the positioned-text layout of the Economy 7 PDF
 * (same column x positions, font sizes and line spacing — the two tables
 * print the same columns). It exercises the pipeline's EV path; it is not
 * evidence of what the EV PDF looks like.
 *
 * Once a real EV PDF has been read, replace the fixture with a capture:
 *   node scripts/extract/dump-text-items.mjs ev /path/to/ev.pdf > test/fixtures/consumer-council/ev-text-items.json
 *
 *   node test/fixtures/consumer-council/build-ev-fixture.mjs
 */

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// Rows as printed on the EV landing page, 17/12/2026. The name and payment
// cells keep the page's own line breaks; the information cell keeps its
// bullet items, which wrap below.
const SUPPLIERS = [
  {
    name: 'Budget Energy',
    rows: [
      {
        name: ['Bill Pay EV 16% Discount'],
        payment: ['Direct Debit e-bill', 'Direct Debit postal bill', 'Pay on receipt of bill', 'Pay on receipt of e-bill'],
        rates: ['39.470p', '16.690p', '26.320p'],
        info: ['1 Year fixed term discount of 16% on Budget standard unit rate.', 'New Budget Energy Customers only']
      }
    ]
  },
  {
    name: 'Firmus Energy',
    rows: [
      {
        name: ['Keypad EV Saver 7.5%'],
        payment: ['Prepayment meter'],
        rates: ['37.463p', '18.361p', '18.000p'],
        info: ['7.5% discount off the standard unit rate for a 12 month fixed term.', 'Available to new Firmus electricity customers.']
      },
      {
        name: ['BillPay EV Direct Debit E-Bill 6%'],
        payment: ['Direct Debit e-bill'],
        rates: ['39.480p', '18.800p', '24.000p'],
        info: ['No contract', 'No exit fee', 'Quarterly billing']
      },
      {
        name: ['BillPay EV Direct Debit E-Bill 4%'],
        payment: ['Direct Debit e-bill'],
        rates: ['40.320p', '19.200p', '24.000p'],
        info: ['4% discount on standard rate', 'No contract', 'No exit fee', 'Quarterly billing']
      },
      {
        name: ['KeyPad EV Standard'],
        payment: ['Prepayment meter'],
        rates: ['40.500p', '19.850p', '18.000p'],
        info: ['No contract', 'No exit fee']
      },
      {
        name: ['BillPay EV E-Bill 2%'],
        payment: ['Direct Debit e-bill', 'Pay on receipt of e-bill'],
        rates: ['41.160p', '19.600p', '24.000p'],
        info: ['No contract', 'No exit fee']
      },
      {
        name: ['BillPay EV Standard'],
        payment: ['Direct Debit e-bill', 'Pay on receipt of e-bill'],
        rates: ['42.000p', '20.000p', '24.000p'],
        info: ['No contract', 'No exit fee']
      }
    ]
  },
  {
    name: 'Power NI',
    rows: [
      {
        name: ['EV Nightshift with monthly Direct Debit and online billing'],
        payment: ['Direct Debit e-bill'],
        rates: ['39.570p', '18.920p', '14.420p'],
        info: [
          '6% discount up to £15 per quarter, equivalent to £60 per year.',
          '3,200 kWh for home energy use (75% day and 25% night).',
          '2,500 kWh for electric vehicle use ina year, charged at the night rate.',
          'No fixed term contracts',
          'No exit fees',
          'Paperless billing',
          'You can monitor your energy use',
          'Access to Power NI Perks'
        ]
      }
    ]
  },
  {
    name: 'Share Energy',
    rows: [
      {
        name: ['Share EV Keypad'],
        payment: ['Prepayment meter'],
        rates: ['36.490p', '17.190p', '16.670p'],
        info: ['No fixed term', 'No exit fee']
      },
      {
        name: ['Share EV- Direct debit e-bill', 'Share EV- Pay on receipt of e-bill'],
        payment: ['Direct Debit e-bill', 'Pay on receipt of e-bill'],
        rates: ['36.490p', '17.190p', '13.330p'],
        info: ['No exit fee', 'No fixed term']
      },
      {
        name: ['Share EV- Direct debit postal bill'],
        payment: ['Direct Debit postal bill'],
        rates: ['36.490p', '17.190p', '13.330p'],
        info: ['No fixed term', 'No exit fee']
      }
    ]
  }
];

// Column x positions and widths (in characters) of the Economy 7 PDF.
const COLUMNS = {
  supplier: { x: 67.1, width: 8 },
  name: { x: 109.5, width: 21 },
  payment: { x: 195.8, width: 15 },
  day: { x: 260.0 },
  night: { x: 321.3 },
  standing: { x: 384.5 },
  info: { x: 452.1, width: 27 }
};
const HEADERS = [
  [67.1, ['SUPPLIER']],
  [109.5, ['TARIFF NAME']],
  [195.8, ['PAYMENT &', 'BILLING METHOD']],
  [260.0, ['DAY UNIT RATE', 'PENCE PER', 'UNIT/KWH']],
  [321.3, ['NIGHT UNIT RATE', 'PENCE PER', 'UNIT/KWH']],
  [384.5, ['STANDING', 'CHARGE PENCE', 'PER DAY']],
  [444.1, ['ADDITIONAL INFORMATION']]
];
const LINE = 10.75;
const ROW_GAP = 19.5;
const PAGE_TOP = 739.7;
const PAGE_BOTTOM = 60;

/** Wraps text to lines of at most `width` characters, at word boundaries. */
function wrap(text, width) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (line && (line + ' ' + word).length > width) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

const items = [];
const push = (page, x, y, fontSize, text, fontName = 'F1') => items.push({ page, x, y: Math.round(y * 1000) / 1000, fontName, fontSize, text });

// Page 1: title and introduction, as the other tables print them.
push(1, 62.362, 687.856, 22, 'EV Price Comparison Table', 'F2');
push(1, 62.362, 642.574, 11, 'See all available EV tariffs in Northern Ireland and see if you could save by switching');
push(1, 62.362, 625.673, 11, 'supplier, tariff or billing method.');

let page = 1;
let y = 0;
const header = () => {
  for (const [x, lines] of HEADERS) lines.forEach((text, i) => push(page, x, y - i * 9.25, 6, text, 'F2'));
  y -= 3 * 9.25 + 9.95;
};

for (const supplier of SUPPLIERS) {
  page += 1;
  y = PAGE_TOP;
  push(page, 62.362, y, 12, supplier.name, 'F2');
  y -= 28.3;
  header();
  for (const row of supplier.rows) {
    const cells = {
      supplier: wrap(supplier.name, COLUMNS.supplier.width),
      name: row.name.flatMap((n) => wrap(n, COLUMNS.name.width)),
      payment: row.payment.flatMap((p) => wrap(p, COLUMNS.payment.width)),
      info: row.info.flatMap((i) => wrap(i, COLUMNS.info.width))
    };
    const height = Math.max(...Object.values(cells).map((c) => c.length));
    if (y - height * LINE < PAGE_BOTTOM) {
      page += 1;
      y = PAGE_TOP - 28.3;
      header();
    }
    for (const [key, lines] of Object.entries(cells)) lines.forEach((text, i) => push(page, COLUMNS[key].x, y - i * LINE, 7, text));
    row.rates.forEach((text, i) => push(page, [COLUMNS.day.x, COLUMNS.night.x, COLUMNS.standing.x][i], y, 7, text));
    y -= (height - 1) * LINE + ROW_GAP;
  }
}

// Last page: the statement, as the Economy 7 PDF prints it.
page += 1;
push(page, 69.9, 731.9, 8, 'This table is a guide using the latest tariffs provided by electricity suppliers. The amount you pay per unit should be');
push(page, 69.9, 719.6, 8, 'on your most recent bill or you can get this information from your current supplier. You should contact your');
push(page, 69.9, 707.3, 8, 'preferred supplier to obtain more information about their tariffs, discounts and terms and conditions');
push(page, 69.9, 687.0, 8, 'Prices for 17/12/2026 including VAT of 5%. Some tariffs may be available to new customers only. (Annual cost is');
push(page, 69.9, 674.7, 8, 'calculated using a typical annual consumption of 3,200kWh and is based on unit rate and standing charge where');
push(page, 69.9, 662.4, 8, 'applicable including VAT at 5%)');

const fixture = {
  provenance: {
    tariff_family: 'ev',
    tariff_family_label: 'EV',
    landing_page_url: 'https://www.consumercouncil.org.uk/consumers/help-consumers/electricity-oil-and-gas/switching-electricity-or-gas-supplier/ev-price',
    source_comparison_date: '2026-12-17',
    captured_by: 'test/fixtures/consumer-council/build-ev-fixture.mjs',
    synthetic: true,
    note: 'BUILT, NOT CAPTURED. Reproduces the rows the live EV landing page printed for 17/12/2026 in the Economy 7 PDF layout, because the PDF could not be downloaded when the EV table was added. It tests the pipeline, not the real document. Replace with a capture from scripts/extract/dump-text-items.mjs once a real EV PDF has been read.'
  },
  pageCount: page,
  fontCount: 2,
  items
};

const out = join(dirname(fileURLToPath(import.meta.url)), 'ev-text-items.json');
writeFileSync(out, JSON.stringify(fixture, null, 2) + '\n');
console.log(`Wrote ${items.length} items over ${page} pages to ${out}`);
