import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { link, mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Config } from "./config.ts";
import type { Store } from "./db.ts";
import { AppError } from "./errors.ts";

const digest = (value: string) => createHash("sha256").update(value).digest();
export class Auth {
  constructor(
    private readonly db: Store,
    private readonly config: Config,
    private readonly signingKey: string,
  ) {}
  async session(accessKey?: string, credentials?: { email: string; password: string }) {
    let owner = "local-user";
    if (credentials) owner = await this.supabaseOwner(credentials.email, credentials.password);
    else if (
      this.config.mode === "live" &&
      (!accessKey ||
        !this.config.accessKey ||
        !timingSafeEqual(digest(accessKey), digest(this.config.accessKey)))
    )
      throw new AppError("Saisissez la clé d’accès Alineo ou connectez-vous par e-mail", 401);
    const token = randomBytes(32).toString("base64url");
    await this.db.put("system", "sessions", {
      id: digest(token).toString("hex"),
      owner,
      expiresAt: Date.now() + 24 * 60 * 60 * 1000,
    });
    return { token, mode: this.config.mode, owner };
  }
  async signUp(email: string, password: string) {
    const { url, key } = this.supabaseConfig();
    const endpoint = new URL("/auth/v1/signup", url);
    endpoint.searchParams.set("redirect_to", this.config.publicWebUrl ?? this.config.publicUrl);
    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: { apikey: key, "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new AppError("Le service de connexion est temporairement indisponible", 503);
    }
    if (response.ok) return { confirmationRequired: true };
    if (response.status === 429)
      throw new AppError("Trop de tentatives d’inscription. Réessayez dans une minute.", 429);
    // Never return provider details or disclose whether an address already has an account.
    throw new AppError(
      "Impossible de créer le compte. Vérifiez l’adresse e-mail et réessayez.",
      400,
    );
  }
  private supabaseConfig() {
    if (!this.config.supabaseUrl || !this.config.supabasePublishableKey)
      throw new AppError("La connexion par e-mail n’est pas configurée pour cet espace", 503);
    return { url: this.config.supabaseUrl, key: this.config.supabasePublishableKey };
  }
  private async supabaseOwner(email: string, password: string) {
    const { url, key } = this.supabaseConfig();
    const endpoint = new URL("/auth/v1/token?grant_type=password", url);
    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: { apikey: key, "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new AppError("Le service de connexion est temporairement indisponible", 503);
    }
    if (response.status === 429)
      throw new AppError("Trop de tentatives de connexion. Réessayez dans une minute.", 429);
    if (!response.ok)
      throw new AppError("Adresse e-mail ou mot de passe incorrect, ou adresse non confirmée", 401);
    const result: unknown = await response.json().catch(() => null);
    if (
      typeof result !== "object" ||
      result === null ||
      !("access_token" in result) ||
      typeof result.access_token !== "string" ||
      !("user" in result) ||
      typeof result.user !== "object" ||
      result.user === null ||
      !("id" in result.user) ||
      typeof result.user.id !== "string" ||
      !result.user.id
    )
      throw new AppError("Supabase Auth a renvoyé une identité invalide", 502);
    return result.user.id;
  }
  async owner(authorization?: string, sessionHeader?: string) {
    // Keep the bearer header as the standard transport, with a duplicate session header as a
    // fallback for same-origin preview proxies that drop Authorization before forwarding.
    const token = authorization?.startsWith("Bearer ") ? authorization.slice(7) : sessionHeader;
    if (!token) throw new AppError("Sign in to Alineo", 401);
    const id = digest(token).toString("hex");
    const session = await this.db.get<{ owner: string; expiresAt: number }>(
      "system",
      "sessions",
      id,
    );
    if (!session || session.expiresAt < Date.now()) {
      // Expired sessions can never be valid again, so drop the row instead of keeping it forever.
      // Best-effort: a failed cleanup must not turn the rejection into a 5xx.
      if (session) await this.db.remove("system", "sessions", id).catch(() => {});
      throw new AppError("Session expired. Sign in again.", 401);
    }
    return session.owner;
  }
  async revoke(authorization?: string, sessionHeader?: string) {
    const token = authorization?.startsWith("Bearer ") ? authorization.slice(7) : sessionHeader;
    if (token) await this.db.remove("system", "sessions", digest(token).toString("hex"));
  }
  sign(owner: string, path: string) {
    const expires = String(Date.now() + 15 * 60 * 1000);
    const signature = createHmac("sha256", this.signingKey)
      .update(`${owner}\n${path}\n${expires}`)
      .digest("hex");
    return `${this.config.publicUrl}${path}?owner=${encodeURIComponent(owner)}&expires=${expires}&signature=${signature}`;
  }
  verify(url: URL) {
    const owner = url.searchParams.get("owner") ?? "";
    const expires = url.searchParams.get("expires") ?? "";
    const signature = url.searchParams.get("signature") ?? "";
    if (
      !owner ||
      !/^\d+$/.test(expires) ||
      Number(expires) < Date.now() ||
      !/^\w{64}$/.test(signature)
    )
      throw new AppError("Document link expired; refresh the workspace", 401);
    const expected = createHmac("sha256", this.signingKey)
      .update(`${owner}\n${url.pathname}\n${expires}`)
      .digest("hex");
    if (!timingSafeEqual(Buffer.from(expected), Buffer.from(signature)))
      throw new AppError("Invalid access link", 403);
    return owner;
  }
}
export async function createAuth(db: Store, config: Config) {
  await mkdir(config.dataDir, { recursive: true, mode: 0o700 });
  // Render Free has an ephemeral filesystem. Derive a separate signing key from the
  // stable encryption secret so PDF links survive restarts and multiple instances.
  const key = config.encryptionKey
    ? createHmac("sha256", config.encryptionKey)
        .update("alineo-file-link-signing-v1")
        .digest("base64")
    : await readOrCreate(join(config.dataDir, "session-signing-key"), () =>
        randomBytes(32).toString("base64"),
      );
  return new Auth(db, config, key);
}
/** Reads a private file, or creates it without replacing another process's value. */
export async function readOrCreate(path: string, create: () => string) {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
  }
  let value = create();
  const temporary = `${path}.${randomBytes(16).toString("hex")}.tmp`;
  await writeFile(temporary, value, { mode: 0o600, flag: "wx" });
  try {
    // Publish only complete bytes, without replacing another process's value.
    await link(temporary, path);
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error;
    value = await readFile(path, "utf8");
  } finally {
    await unlink(temporary);
  }
  return value;
}
