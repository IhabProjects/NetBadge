/**
 * Evals that call OpenAI cost real money, so they only run with --paid.
 * Without it, consent and summary evals run on the code rules alone (free) and paid-only evals exit.
 */
export const paid = process.argv.includes('--paid');

export function requirePaid(what: string, estimateUsd: string) {
  if (paid) {
    console.log(`Paid run: ${what} (estimated ${estimateUsd}).`);
    return;
  }
  console.log(`${what} calls OpenAI (estimated ${estimateUsd}). Add --paid to run it.`);
  process.exit(0);
}
