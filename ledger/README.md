# ONCE / Sample ledger

Open **ONCE-Ledger.html** in a current browser. No installation, account or network is needed for the sample. It contains five fictional client files, 21 bank credits and 31 open invoices. The initial result is 16 proposals and five exceptions. Three profiles use QuickBooks Online labels and two use Xero.

## Review a receipt

1. **Linden B103** starts with a $1 shortfall. Compare the fee statements. The second sample shows $43 in fees instead of $42. The Python engine evaluated both versions. Applying the revision changes the expected net to $1,507. Approve locally, then check Activity log. Reopen the credit to restore the earlier version.
2. **Aster B102** names two invoices. One approval takes $730 and $1,250 out of the open invoice view for Aster. Matching identifiers in the other files remain untouched.
3. **Aster B104** has two possible $570 invoices. Neither can be approved. Save a draft request as a note. Nothing is sent. Two payments claim the same invoice in Field. Forma has a payer mismatch.
4. **Client status** shows each file’s outstanding items and the last snapshot time. A client with no exceptions can still have unreviewed credits. Choose a client from All clients. Search with / or use the arrow keys to move through the credit list on desktop.
5. Export before closing the window. To start over, open the question mark and select Reset sample decisions. On mobile, use the menu to open Review guide.

## What an export includes

The selected client determines the export. Search terms and status filters only change the screen. The default export includes everyone. The HTML always contains the entire input, even after filtering. Never distribute a multi-client HTML to an individual client.

The CSV has one line per bank credit. Bank references, settlement references, candidates and approved invoices have separate columns. A blank difference means the available records do not support a reliable comparison. For a payout the difference compares the bank amount with the processor net. Check the exception column even when the difference is zero. A name conflict or disputed claim still blocks approval.

The approver and approval time are separate from the most recent editor. A reopened item loses its current approval. The JSON retains earlier decisions, the original inputs, available revisions, the per-file summary and each event’s matching rule and fee basis. Use JSON for exact source values. CSV text that resembles a spreadsheet formula is prefixed with an apostrophe.

## Build and test

Use Python 3.10 or later. Run these commands from the ledger directory. Choose an unused output name to protect previous reports. The generator and the unit tests use the Python standard library.

    python -B build.py demo second-copy.html
    python -B -m unittest discover -s tests -v

Optional browser tests require Playwright and its Chromium runtime. Set CHROMIUM to the path of a compatible executable when using a non-default browser. The browser test uses a new offline profile with temporary downloads.

    python -B tests/browser.py

The sample CSV files are in demo/. ledger.py validates input and matches credits. build.py packages the results with index.in, style.css, app.js and the IBM Plex Sans fonts in assets/. Each build records the generation time in UTC. The tests in tests/ cover the matching logic, simulated responses and the standalone file.

## Edit rules and add a client

Keep the sample unchanged. Create a separate directory with clients.csv, bank.csv, invoices.csv and payouts.csv. Copy the headers exactly, including the header for an empty payout file. Use UTF-8. Omit revised-payouts.csv. The comparison between two fee statements is specific to the bundled case.

* In clients.csv add a row such as `North,QBO,USD,14`. Use a unique file key, QBO or Xero, and one of USD, EUR, GBP, CAD or AUD. The last field is the permitted lag in days for each step, from 0 to 90.
* Use the same key and currency in the other files. Row IDs are unique per client within each file. Use YYYY-MM-DD dates. Amounts are positive whole cents. Fees and refunds can be zero.
* For direct payments, enter the invoice references shown on the remittance. Separate multiple references with `|`. The payer must agree after normalizing case and whitespace. The dates must fall in sequence and the amounts must balance exactly. Without a reference, the engine can suggest unclaimed invoices by name, amount and date. It cannot approve them.
* For a batch, enter the settlement ID in the bank row and leave the bank invoice references empty. The processor name, unique payout ID, sum of invoice balances and documented deductions must agree. Use the actual settlement date between the invoice and the bank dates. The lag applies to each of those two steps. The engine cannot infer a fee from the difference.
* Run `python -B build.py my-inputs review-01.html` after any change. Check the input counts and the chosen file before reviewing proposals. To change the date window, edit days and regenerate. Other matching conditions are fixed in the code.

## Accounting and integration boundaries

This is a read-only review of incoming credits. It assumes the invoice snapshot was taken before applying these receipts. If a Stripe or Shopify integration already recorded payment, check the clearing account against settlement detail before allocating cash. Do not apply a deposit to an invoice that has already been paid. External changes, source completeness and statement balances are unverified. Debits, bills, reversals, partial payments and currency conversion are outside this sample.

The optional fetch.py adapters only read open customer invoices. The HTML never calls them. They were tested with simulated responses. An authorized operator can supply ACCOUNTING_ACCESS_TOKEN locally and run the following commands after verifying the file-to-tenant mapping. Keep tokens out of files and messages.

    python -B fetch.py Aster QBO COMPANY_ID
    python -B fetch.py Forma Xero TENANT_UUID

Each successful run prints invoice CSV to standard output. Review raw data before opening it in a spreadsheet. When combining files, keep one header and verify totals against the correct company at a consistent cut-off. The reader checks repeated IDs and inconsistent page information where supplied. Missing totals, simultaneous edits and upstream filters can still affect completeness. Failure produces ALERT on standard error and a nonzero exit status.

Live consent, renewable OAuth, tenant binding, retries, scheduled runs, delivered alerts, authenticated approvals and posting require separate implementation and testing. Before agreeing to a live pilot, identify posted ledger records versus pending bank feed lines. Check whether the client accepts an approved bank export and processor settlement detail. Complete the actual bank reconciliation in the accounting product.

- [QuickBooks Online invoice queries](https://developer.intuit.com/docs/api/accounting/invoice)
- [Intuit developer support on pending feeds](https://help.developer.intuit.com/s/question/0D5TR00001a1LyM0AU/can-you-confirm-the-supported-api-to-fetch-and-post-banking-for-review-pending-bank-feed-transactions-our-automation-pulls-gl-posted-txns-then-needs-to-acceptmatchcategorize-pending-feed-items-and-create-posted-expensetransferdeposit-records)
- [Xero invoices](https://developer.xero.com/documentation/api/accounting/invoices)
- [Xero bank statements](https://developer.xero.com/documentation/api/accounting/bankstatements)
- [Xero BankTransactions](https://developer.xero.com/documentation/api/accounting/banktransactions)

## Local history

Use one browser window. The name is self-declared. History is editable local browser data associated with the inputs. The app checks transitions during replay and warns if stored data is invalid. If two windows diverge, reload before continuing. Storage settings, private browsing and moving the file may affect recovery. A changed input fingerprint starts a separate history. Retain the original files and private exports. This log provides no cryptographic proof of identity or protection against tampering.

