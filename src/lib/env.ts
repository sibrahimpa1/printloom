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
  /** Encrypts stored Google tokens. Null when a deployed app still has a missing, short or example secret. */
  get appSecret(): string | null {
    const s = get("APP_SECRET");
    if (s && s.length >= 32 && !s.startsWith("change-me")) return s;
    return env.isLocal ? s ?? "local-only-secret-for-development-0000" : null;
  },
  /** True only when the public address is this machine. */
  get isLocal() {
    return /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(env.appUrl);
  },
  /** Set when a reverse proxy in front of the app appends the client address to X-Forwarded-For. */
  get trustProxy() {
    return get("TRUST_PROXY") === "1";
  },
  get chromeNoSandbox() {
    return get("CHROME_NO_SANDBOX") === "1";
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
  /** Simulated billing gives plans away, so a deployed app has to ask for it by name. */
  get demoBilling() {
    return !features.stripeLive && (env.isLocal || get("DEMO_BILLING") === "1");
  },
  get googleLive() {
    return !!(env.googleClientId && env.googleClientSecret && env.appSecret);
  },
};
