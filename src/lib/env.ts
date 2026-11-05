/**
 * Central runtime configuration. Every external integration has a "live" flag:
 * when its keys are missing, Printloom falls back to a local demo implementation
 * so the product still runs end to end before keys are added.
 */
const get = (k: string) => {
  const v = process.env[k];
  return v && v.trim() !== "" ? v.trim() : undefined;
};

export const env = {
  get databaseUrl() {
    return get("DATABASE_URL") ?? "postgres://printloom:printloom@localhost:5446/printloom";
  },
  get appUrl() {
    return (get("APP_URL") ?? "http://localhost:3200").replace(/\/$/, "");
  },
  get appSecret() {
    return get("APP_SECRET") ?? "dev-insecure-secret-change-me-please-0000";
  },
  get storageDir() {
    return get("STORAGE_DIR") ?? "./storage";
  },
  get chromePath() {
    return get("CHROME_PATH");
  },
  get anthropicKey() {
    return get("ANTHROPIC_API_KEY");
  },
  get anthropicModel() {
    return get("ANTHROPIC_MODEL") ?? "claude-opus-5-5";
  },
  get stripeKey() {
    return get("STRIPE_SECRET_KEY");
  },
  get stripeWebhookSecret() {
    return get("STRIPE_WEBHOOK_SECRET");
  },
  get googleClientId() {
    return get("GOOGLE_CLIENT_ID");
  },
  get googleClientSecret() {
    return get("GOOGLE_CLIENT_SECRET");
  },
  get isProd() {
    return process.env.NODE_ENV === "production";
  },
};

export const features = {
  get aiLive() {
    return !!env.anthropicKey;
  },
  get stripeLive() {
    return !!env.stripeKey;
  },
  get googleLive() {
    return !!(env.googleClientId && env.googleClientSecret);
  },
};
