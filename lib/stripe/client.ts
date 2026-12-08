import "server-only";
import Stripe from "stripe";

let cached: Stripe | null = null;

/** Server-only Stripe client (secret key from STRIPE_SECRET_KEY). Created lazily. */
export function getStripe(): Stripe {
  if (cached) return cached;
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) {
    throw new Error("Missing Stripe configuration: STRIPE_SECRET_KEY must be set.");
  }
  cached = new Stripe(key);
  return cached;
}
