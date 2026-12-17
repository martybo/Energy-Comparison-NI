# Updating the tariffs by hand

Use this when the automatic download fails. The Consumer Council site has
refused GitHub's servers (HTTP 403) since December 2026. When a scheduled run
is refused, it opens an issue titled **"Automatic tariff download refused —
upload the PDFs manually"** that links back here.

Everything after the upload is the same as an automatic run: the same
extraction, the same checks against the published data, and the same pull
request for you to review. Nothing is published until you merge it.

## Steps

1. **Download all three tables.** Open each page and tap **View PDF**:
   - [Economy 7 price comparison table](https://www.consumercouncil.org.uk/consumers/help-consumers/electricity-oil-and-gas/switching-electricity-or-gas-supplier/economy-7)
   - [Electricity (24-hour) price comparison table](https://www.consumercouncil.org.uk/consumers/help-consumers/electricity-oil-and-gas/switching-electricity-or-gas-supplier/electricity-price-comparison-table)
   - [EV price comparison table](https://www.consumercouncil.org.uk/consumers/help-consumers/electricity-oil-and-gas/switching-electricity-or-gas-supplier/ev-price)

2. **Rename them** exactly:
   - Economy 7 → `economy7.pdf`
   - 24-hour → `standard.pdf`
   - EV → `ev.pdf`

   The names are how the run tells them apart. A 24-hour table in place of
   either of the others is caught (its column headings differ), but the
   Economy 7 and EV tables print the same columns, so take care not to swap
   those two: the run would read each as the other.

3. **Upload all three in one commit.** On GitHub, open this folder, choose
   **Add file → Upload files**, add the three PDFs and commit to `main`. Uploading a
   file with the same name replaces last time's copy.

4. **Wait for the run.** The upload starts the *Consumer Council tariff
   extraction* workflow on its own (Actions tab). It finishes in under a
   minute and does one of these:
   - **Prices changed:** opens a pull request. Its description says it was
     read from uploaded PDFs, and gives the date each table states. Check the
     dates, then merge to publish.
   - **Prices unchanged:** no pull request, because the published data is
     already right.
   - **Fails:** the run's summary says why. The usual causes are a missing or
     misnamed file, a file that is not a PDF (for example, a saved web page),
     or a PDF dated **before** the published data. An older table is never
     proposed, so newer prices can't be replaced by mistake.

5. **Close the issue** once the update is done.

## Good to know

- All three PDFs are needed every time. A run that could not read every table
  has an incomplete picture and proposes nothing.
- A table with an open question (for example a new fixed-term tariff, where
  nobody has yet recorded what it reverts to) holds back only that table.
  The pull request lists what needs deciding.
- The PDFs stay in this folder as a record. Each published dataset's
  provenance (under `docs/`) records the PDF's size and content hash and the
  commit that uploaded it, so it can be matched to the exact file that was
  read.
- They are not part of the live site: the deploy copies only `index.html`,
  `src/` and `data/`.
- You can also start a run by hand: **Actions → Consumer Council tariff
  extraction → Run workflow**, with the source set to `manual`.
