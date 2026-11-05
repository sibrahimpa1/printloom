/**
 * Creates (idempotently) the Printloom products, the four prices
 * (Creator/Pro × monthly/annual, found by lookup_key) and a Customer Portal
 * configuration in the Stripe account behind STRIPE_SECRET_KEY.
 * Usage: npm run stripe:setup
 */
import "dotenv/config";
import { ensurePrices, ensurePortalConfiguration } from "../src/lib/billing/stripe";

if (!process.env.STRIPE_SECRET_KEY) {
  console.error("Set STRIPE_SECRET_KEY in .env first (use a test-mode key: sk_test_…).");
  process.exit(1);
}
if (!process.env.STRIPE_SECRET_KEY.startsWith("sk_test_")) console.warn("⚠ This is not a test-mode key — products will be created in LIVE mode.");
const prices = await ensurePrices();
for (const [k, v] of Object.entries(prices)) console.log(`${k.padEnd(28)} ${v}`);
console.log(`Customer portal configuration: ${await ensurePortalConfiguration()}`);
process.exit(0);
