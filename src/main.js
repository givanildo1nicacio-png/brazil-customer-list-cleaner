import { Actor } from 'apify';
import { cleanCustomerList } from './cleaner.js';

await Actor.init();
const input = (await Actor.getInput()) ?? {};
const { rows, summary } = cleanCustomerList(input);

await Actor.pushData(rows);
await Actor.setValue('SUMMARY', summary);
await Actor.setValue('OUTPUT', summary);

// Monetization (see README "Pricing"): custom pay-per-event event named
// "record-cleaned" (US$0.002 per event = US$2.00 per 1,000 records),
// defined in the Apify monetization wizard. Charged ONLY for valid, unique,
// non-opted-out records; invalid/duplicate/opted-out records are free and
// empty or unparseable input charges zero. Charging happens after the data
// is saved.
if (summary.chargeableRecords > 0) {
  try {
    await Actor.charge({ eventName: 'record-cleaned', count: summary.chargeableRecords });
  } catch (error) {
    // No price configured yet (e.g. private development runs): keep the run
    // successful, but make the missing billing visible in the log.
    console.warn(`Charging skipped: ${error?.message ?? error}`);
  }
}

console.log(
  `Cleaned ${summary.total} records: ${summary.valid} valid, ${summary.invalid} invalid, `
  + `${summary.duplicates} duplicates, ${summary.optedOut} opted out `
  + `(${summary.chargeableRecords} chargeable)`,
);
await Actor.exit();
