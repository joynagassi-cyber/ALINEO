import { createHash, randomUUID } from "node:crypto";
import { link, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import type { Artifact } from "../../../packages/domain/src/index.ts";
import { fillPdf, inspectPdf } from "../../../packages/integrations/src/pdf.ts";
import type { Auth } from "./auth.ts";
import type { Config } from "./config.ts";
import type { Store } from "./db.ts";
import { AppError } from "./errors.ts";

const FILE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function sanitizeFileName(name: string): string {
  const base = name.split(/[\\/]/).at(-1) ?? "document.pdf";
  // Slice code points, not UTF-16 units, so a surrogate pair is never split in half.
  const cleaned = Array.from(base)
    .filter((character) => character.charCodeAt(0) >= 32 && character.charCodeAt(0) !== 127)
    .slice(0, 180)
    .join("");
  return cleaned || "document.pdf";
}

function assertFileId(id: string): void {
  if (!FILE_ID.test(id)) throw new AppError("File not found", 404);
}

// Keyed operations need the same ID on every retry, so the ID is derived from the
// owner and operation key instead of random. It is shaped as a version 5 UUID
// (first 128 bits of a SHA-256 hash, version and variant bits set) so it is
// accepted anywhere a random file UUID is.
export function deterministicFileId(owner: string, operationKey: string): string {
  const bytes = createHash("sha256")
    .update(JSON.stringify([owner, operationKey]))
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export class Files {
  constructor(
    private readonly db: Store,
    private readonly config: Config,
    private readonly auth: Auth,
  ) {}
  async import(
    owner: string,
    name: string,
    bytes: Uint8Array,
    source: string,
    parentId?: string,
    operationKey?: string,
  ): Promise<Artifact> {
    const id = operationKey === undefined ? randomUUID() : deterministicFileId(owner, operationKey);
    if (operationKey !== undefined) {
      const existing = await this.db.get<Artifact>(owner, "files", id);
      if (existing) return this.signed(owner, existing);
    }
    if (bytes.length > 10 * 1024 * 1024) throw new AppError("PDFs must be 10 MB or smaller", 413);
    let metadata = await inspectPdf(bytes);
    if (metadata.pageCount > 500) throw new AppError("PDFs must have 500 pages or fewer", 422);
    if (this.config.fileStorage === "supabase") {
      const existing = await this.uploadSupabase(owner, id, bytes, operationKey !== undefined);
      if (existing) {
        bytes = existing;
        metadata = await inspectPdf(bytes);
      }
    } else {
      const directory = join(this.config.dataDir, "files");
      await mkdir(directory, { recursive: true, mode: 0o700 });
      const path = this.pathFor(id);
      if (operationKey === undefined) {
        await writeFile(path, bytes, { mode: 0o600, flag: "wx" });
      } else {
        const temporary = `${path}.${randomUUID()}.tmp`;
        try {
          await writeFile(temporary, bytes, { mode: 0o600, flag: "wx" });
          try {
            await link(temporary, path);
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
            bytes = await readFile(path);
            metadata = await inspectPdf(bytes);
          }
        } finally {
          await rm(temporary, { force: true });
        }
      }
    }
    const safeName = sanitizeFileName(name);
    const artifact: Artifact = {
      id,
      name: safeName,
      mimeType: "application/pdf",
      size: bytes.length,
      pageCount: metadata.pageCount,
      fields: metadata.fields,
      url: "",
      createdAt: new Date().toISOString(),
      source,
      parentId,
    };
    if (operationKey === undefined) {
      await this.db.put(owner, "files", artifact);
      return this.signed(owner, artifact);
    }
    const persisted = await this.db.insertIfAbsent(owner, "files", artifact);
    return this.signed(owner, persisted ?? (await this.get(owner, id)));
  }
  signed(owner: string, file: Artifact): Artifact {
    return { ...file, url: this.auth.sign(owner, `/api/files/${file.id}/content`) };
  }
  async list(owner: string) {
    return (await this.db.list<Artifact>(owner, "files")).map((file) => this.signed(owner, file));
  }
  async get(owner: string, id: string) {
    assertFileId(id);
    const file = await this.db.get<Artifact>(owner, "files", id);
    if (!file) throw new AppError("File not found", 404);
    return file;
  }
  private storageUrl(owner: string, id: string, download = false) {
    assertFileId(id);
    const { supabaseUrl, supabaseStorageBucket } = this.config;
    if (!supabaseUrl || !supabaseStorageBucket)
      throw new AppError("Private file storage is not configured", 503);
    const ownerKey = createHash("sha256").update(owner).digest("hex");
    const objectPath = `${ownerKey}/${id}.pdf`;
    const prefix = download ? "authenticated/" : "";
    const encoded = [supabaseStorageBucket, ...objectPath.split("/")]
      .map((part) => encodeURIComponent(part))
      .join("/");
    return new URL(`/storage/v1/object/${prefix}${encoded}`, supabaseUrl);
  }

  private storageHeaders(): Record<string, string> {
    const key = this.config.supabaseServiceRoleKey;
    if (!key) throw new AppError("Private file storage is not configured", 503);
    return { apikey: key, Authorization: `Bearer ${key}` };
  }

  private async uploadSupabase(
    owner: string,
    id: string,
    bytes: Uint8Array,
    allowExisting: boolean,
  ) {
    let response: Response;
    try {
      response = await fetch(this.storageUrl(owner, id), {
        method: "POST",
        headers: {
          ...this.storageHeaders(),
          "Content-Type": "application/pdf",
          "x-upsert": "false",
        },
        body: Buffer.from(bytes),
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw new AppError("Private file storage is temporarily unavailable", 503);
    }
    if (response.ok) return undefined;
    if (allowExisting && (response.status === 400 || response.status === 409)) {
      const existing = await this.downloadSupabase(owner, id, true);
      if (existing) return existing;
    }
    throw new AppError("Could not save this file to private storage", 502);
  }

  private async downloadSupabase(owner: string, id: string, allowMissing = false) {
    let response: Response;
    try {
      response = await fetch(this.storageUrl(owner, id, true), {
        headers: this.storageHeaders(),
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw new AppError("Private file storage is temporarily unavailable", 503);
    }
    if (allowMissing && response.status === 404) return undefined;
    if (!response.ok) throw new AppError("Could not read this file from private storage", 502);
    return Buffer.from(await response.arrayBuffer());
  }

  private pathFor(id: string): string {
    assertFileId(id);
    const directory = resolve(this.config.dataDir, "files");
    const resolved = resolve(directory, `${id}.pdf`);
    if (!resolved.startsWith(`${directory}${sep}`)) throw new AppError("File not found", 404);
    return resolved;
  }
  async bytes(owner: string, id: string) {
    await this.get(owner, id);
    if (this.config.fileStorage === "supabase") {
      const bytes = await this.downloadSupabase(owner, id);
      if (!bytes) throw new AppError("File not found in private storage", 404);
      return bytes;
    }
    return readFile(this.pathFor(id));
  }

  /** Copy old local PDFs into the private bucket without deleting the source disk. */
  async migrateLocalToSupabase(options: { dryRun?: boolean } = {}) {
    if (this.config.fileStorage !== "supabase")
      throw new AppError("Set FILE_STORAGE=supabase before migrating local PDFs", 503);
    const records = await this.db.scan<Artifact>("files");
    let uploaded = 0;
    let alreadyPresent = 0;
    let pendingUpload = 0;
    let verified = 0;

    for (const { owner, value: file } of records) {
      assertFileId(file.id);
      if (file.mimeType !== "application/pdf")
        throw new Error(`File ${file.id} has an unsupported stored MIME type`);
      let localBytes: Buffer | undefined;
      try {
        localBytes = await readFile(this.pathFor(file.id));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
      if (localBytes && (localBytes.length > 10 * 1024 * 1024 || localBytes.length !== file.size))
        throw new Error(`Local file ${file.id} has an unexpected size`);
      if (localBytes) await inspectPdf(localBytes);

      let remoteBytes: Buffer | undefined;
      if (!localBytes) {
        remoteBytes = await this.downloadSupabase(owner, file.id, true);
        if (!remoteBytes)
          throw new Error(`File ${file.id} is missing from both local and private storage`);
        alreadyPresent++;
      } else if (options.dryRun) {
        remoteBytes = await this.downloadSupabase(owner, file.id, true);
        if (remoteBytes) alreadyPresent++;
        else pendingUpload++;
      } else {
        remoteBytes = await this.uploadSupabase(owner, file.id, localBytes, true);
        if (remoteBytes) alreadyPresent++;
        else {
          remoteBytes = await this.downloadSupabase(owner, file.id);
          uploaded++;
        }
      }

      if (remoteBytes) {
        if (remoteBytes.length !== file.size)
          throw new Error(`Private file ${file.id} has an unexpected size`);
        if (localBytes && !localBytes.equals(remoteBytes))
          throw new Error(`Local and private copies of file ${file.id} do not match`);
        await inspectPdf(remoteBytes);
        verified++;
      }
    }

    return { total: records.length, uploaded, alreadyPresent, pendingUpload, verified };
  }

  async fill(
    owner: string,
    id: string,
    values: Record<string, string | boolean>,
    operationKey?: string,
  ) {
    const file = await this.get(owner, id);
    const bytes = await this.bytes(owner, id);
    const output = await fillPdf(bytes, values);
    return this.import(
      owner,
      `${file.name.replace(/\.pdf$/i, "")} — filled.pdf`,
      output,
      `Filled from ${file.name}`,
      id,
      operationKey === undefined
        ? undefined
        : JSON.stringify([
            "fill",
            operationKey,
            id,
            Object.keys(values)
              .sort()
              .map((name) => [name, values[name]]),
          ]),
    );
  }
}
