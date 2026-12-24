import { eq } from "drizzle-orm";
import { db, schema } from "../db";
import { env } from "../env";
import { encrypt, decrypt } from "../crypto";

/**
 * "Open in Google Sheets": the user connects Google once (OAuth, scope
 * drive.file = only files this app creates), then we upload the generated
 * .xlsx with conversion to a native Google Sheet in *their* Drive.
 */
const SCOPES = ["openid", "email", "https://www.googleapis.com/auth/drive.file"];
export const redirectUri = () => `${env.appUrl}/api/google/callback`;

export function authUrl(state: string): string {
  const q = new URLSearchParams({
    client_id: env.googleClientId!,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

class GoogleGrantError extends Error {}

async function tokenRequest(body: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env.googleClientId!, client_secret: env.googleClientSecret!, ...body }),
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json()) as { access_token?: string; refresh_token?: string; id_token?: string; error?: string; error_description?: string };
  if (json.error === "invalid_grant") throw new GoogleGrantError("The Google connection was revoked or expired.");
  if (!res.ok || !json.access_token) throw new Error(`Google token error: ${json.error_description ?? json.error ?? res.status}`);
  return json;
}

export async function connectGoogle(userId: string, code: string) {
  const t = await tokenRequest({ code, grant_type: "authorization_code", redirect_uri: redirectUri() });
  if (!t.refresh_token) throw new Error("Google did not return a refresh token. Remove Printloom from your Google account permissions and connect again.");
  let email: string | null = null;
  if (t.id_token) {
    try {
      email = JSON.parse(Buffer.from(t.id_token.split(".")[1], "base64url").toString()).email ?? null;
    } catch {}
  }
  const row = { userId, email, refreshTokenEnc: encrypt(t.refresh_token) };
  await db.insert(schema.googleAccounts).values(row).onConflictDoUpdate({ target: schema.googleAccounts.userId, set: row });
  return email;
}

export async function googleAccount(userId: string) {
  const [row] = await db.select().from(schema.googleAccounts).where(eq(schema.googleAccounts.userId, userId));
  return row ?? null;
}

export async function disconnectGoogle(userId: string) {
  const acc = await googleAccount(userId);
  if (!acc) return;
  // In the body, not the URL: URLs end up in logs.
  try {
    await fetch("https://oauth2.googleapis.com/revoke", { method: "POST", body: new URLSearchParams({ token: decrypt(acc.refreshTokenEnc) }), signal: AbortSignal.timeout(10_000) });
  } catch {}
  await db.delete(schema.googleAccounts).where(eq(schema.googleAccounts.userId, userId));
}

export class GoogleNotConnectedError extends Error {}

/** Upload an .xlsx and let Drive convert it into a Google Sheet. Returns its URL. */
export async function uploadAsGoogleSheet(userId: string, name: string, xlsx: Uint8Array): Promise<string> {
  const acc = await googleAccount(userId);
  if (!acc) throw new GoogleNotConnectedError("Connect your Google account first.");
  let access: string;
  try {
    access = (await tokenRequest({ refresh_token: decrypt(acc.refreshTokenEnc), grant_type: "refresh_token" })).access_token!;
  } catch (e) {
    // Only a refused grant means the connection is gone. A timeout or an outage must not disconnect the customer.
    if (!(e instanceof GoogleGrantError)) throw e;
    await db.delete(schema.googleAccounts).where(eq(schema.googleAccounts.userId, userId));
    throw new GoogleNotConnectedError("Your Google connection expired. Connect it again.");
  }
  const boundary = `printloom${Date.now()}`;
  const meta = JSON.stringify({ name, mimeType: "application/vnd.google-apps.spreadsheet" });
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet\r\n\r\n`),
    xlsx,
    Buffer.from(`\r\n--${boundary}--`),
  ]);
  const res = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink", {
    method: "POST",
    headers: { authorization: `Bearer ${access}`, "content-type": `multipart/related; boundary=${boundary}` },
    body,
    signal: AbortSignal.timeout(60_000),
  });
  const json = (await res.json()) as { id?: string; webViewLink?: string; error?: { message: string } };
  if (!res.ok || !json.id) throw new Error(`Google Drive upload failed: ${json.error?.message ?? res.status}`);
  return json.webViewLink ?? `https://docs.google.com/spreadsheets/d/${json.id}/edit`;
}
