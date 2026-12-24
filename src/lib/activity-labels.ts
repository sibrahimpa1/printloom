/** What the activity log says for each recorded action. */
const LABELS: Record<string, string> = {
  "auth.login": "Logged in",
  "auth.login_failed": "Login failed",
  "auth.signup": "Signed up",
  "auth.password_changed": "Changed password",
  "project.generation_queued": "Asked for a product",
  "project.generated": "Product made",
  "project.generation_failed": "Product failed",
  "project.exported": "Downloaded",
  "project.google_sheets": "Sent to Google Sheets",
  "batch.started": "Started a run",
  "batch.finished": "Run finished",
  "billing.checkout_started": "Opened checkout",
  "billing.demo_subscribed": "Subscribed, simulated",
  "template.used": "Used a template",
  "google.connected": "Connected Google",
  "admin.credits_granted": "Granted credits",
  "admin.user_updated": "Changed an account",
  "admin.template_created": "Published a template",
  "admin.template_updated": "Changed a template",
  "admin.category_updated": "Changed a category",
};

/** Actions without a label still read as words: "project.deleted" becomes "Project deleted". */
export const activityLabel = (action: string) => LABELS[action] ?? action.replace(/[._]/g, " ").replace(/^./, (c) => c.toUpperCase());
