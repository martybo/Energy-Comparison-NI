/**
 * EV tariffs shown alongside Economy 7.
 *
 * The Consumer Council publishes EV tariffs in a table of their own, with the
 * same columns as its Economy 7 table: a day rate, a night rate and a standing
 * charge. They are day/night tariffs, costed exactly like Economy 7 ones, so
 * for someone with a day/night meter they belong in the same ranking. They
 * stay a separate dataset (data/latest-ev.json) with its own provenance; this
 * only combines the two for display.
 *
 * What the tables do not say is when the cheap night period runs, and EV
 * tariffs can use different hours from standard Economy 7. The calculator
 * applies the same night share to both, so every EV result says so.
 */

export const EV_TARIFF_CAVEAT =
  'EV tariff: may need an electric vehicle, and its cheap-rate hours can differ from standard Economy 7. The estimate applies your night share as entered — check the hours with the supplier.';

/**
 * The Economy 7 dataset with the EV dataset's tariffs added.
 *
 * Returns the combined dataset, the ids that came from the EV table (so the
 * page can label them), and any EV tariff left out because its id is already
 * an Economy 7 tariff's — never silently replacing one with the other.
 */
export function withEvTariffs(economy7, ev) {
  if (!ev || !Array.isArray(ev.tariffs) || ev.tariffs.length === 0) {
    return { dataset: economy7, evIds: new Set(), skipped: [] };
  }
  const taken = new Set((economy7.tariffs || []).map((t) => t.id));
  const added = [];
  const skipped = [];
  for (const tariff of ev.tariffs) {
    if (taken.has(tariff.id)) skipped.push(tariff.id);
    else added.push(tariff);
  }
  return {
    dataset: {
      ...economy7,
      payment_methods: { ...(ev.payment_methods || {}), ...(economy7.payment_methods || {}) },
      tariffs: [...(economy7.tariffs || []), ...added]
    },
    evIds: new Set(added.map((t) => t.id)),
    skipped
  };
}
