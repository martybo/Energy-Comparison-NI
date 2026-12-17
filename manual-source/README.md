# Updating the tariffs by hand

Use this when the automatic download fails. The Consumer Council site has
refused GitHub's servers (HTTP 403) since December 2026. When a scheduled run
is refused, it opens an issue titled **"Automatic tariff download refused —
upload the PDFs manually"** that links back here.

Everything after the upload is the same as an automatic run: the same
extraction, the same checks against the published data, and the same pull
request for you to review. Nothing is published until you merge it.

## Steps

1. **Download both tables.** Open each page and tap **View PDF**:
   - [Economy 7 price comparison table](https://www.consumercouncil.org.uk/consumers/help-consumers/electricity-oil-and-gas/switching-electricity-or-gas-supplier/economy-7)
   - [Electricity (24-hour) price comparison table](https://www.consumercouncil.org.uk/consumers/help-consumers/electricity-oil-and-gas/switching-electricity-or-gas-supplier/electricity-price-comparison-table)

2. **Rename them** exactly:
   - Economy 7 → `economy7.pdf`
   - 24-hour → `standard.pdf`

   The names are how the run tells the two apart. A swapped pair is caught
   (each table's column headings are checked), but it fails rather than
   guessing.

3. **Upload both in one commit.** On GitHub, open this folder, choose
   **Add file → Upload files**, add both PDFs and commit to `main`. Uploading a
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

- Both PDFs are needed every time. A run that read only one table has an
  incomplete picture and proposes nothing.
- The PDFs stay in this folder as a record. Each published dataset's
  provenance (under `docs/`) records the PDF's size and content hash and the
  commit that uploaded it, so it can be matched to the exact file that was
  read.
- They are not part of the live site: the deploy copies only `index.html`,
  `src/` and `data/`.
- You can also start a run by hand: **Actions → Consumer Council tariff
  extraction → Run workflow**, with the source set to `manual`.
