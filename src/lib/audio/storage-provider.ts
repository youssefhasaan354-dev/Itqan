import "server-only";

import { getServerEnv } from "@/config/env";
import { isAllowedSafeAudioUrl } from "@/lib/quran/audio-security";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export type AudioProviderKind = "supabase" | "r2" | "bunny" | "external_cdn";

export interface DirectUploadTarget {
  provider: "supabase" | "r2" | "bunny";
  uploadUrl: string;
  method: "PUT" | "POST";
  token?: string;
  storagePath: string;
  resumableEndpoint?: string;
  expiresInSeconds: number;
}

export interface AudioStorageProvider {
  readonly kind: AudioProviderKind;
  createDirectUploadUrl(params: {
    storagePath: string;
    contentType: string;
  }): Promise<DirectUploadTarget>;
  createPlaybackUrl(params: {
    storagePath: string;
    expiresInSeconds?: number;
  }): Promise<string>;
  deleteObject(storagePath: string): Promise<void>;
  getAllowedPublicHost(): string | null;
}

function cleanObjectPath(storagePath: string): string {
  const cleaned = storagePath.trim().replace(/^\/+/, "");
  if (!cleaned || cleaned.includes("..") || cleaned.includes("\\")) {
    throw new Error("Invalid audio storage path.");
  }
  return cleaned;
}

export class SupabaseAudioStorageProvider implements AudioStorageProvider {
  readonly kind = "supabase" as const;
  private readonly bucket = "recitation-audio";

  getAllowedPublicHost(): string | null {
    const url = getServerEnv().NEXT_PUBLIC_SUPABASE_URL;
    if (!url) return null;
    try {
      return new URL(url).hostname.toLowerCase();
    } catch {
      return null;
    }
  }

  async createDirectUploadUrl(params: {
    storagePath: string;
  }): Promise<DirectUploadTarget> {
    const cleanPath = cleanObjectPath(params.storagePath);
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.storage
      .from(this.bucket)
      .createSignedUploadUrl(cleanPath);

    if (error || !data?.signedUrl) {
      throw new Error(
        `Failed to create Supabase audio upload URL: ${error?.message ?? "unknown"}`
      );
    }

    const baseUrl = getServerEnv().NEXT_PUBLIC_SUPABASE_URL?.replace(
      /\/+$/,
      ""
    );

    return {
      provider: "supabase",
      uploadUrl: data.signedUrl,
      method: "PUT",
      token: data.token,
      storagePath: cleanPath,
      resumableEndpoint: baseUrl
        ? `${baseUrl}/storage/v1/upload/resumable`
        : undefined,
      expiresInSeconds: 7200,
    };
  }

  async createPlaybackUrl(params: {
    storagePath: string;
    expiresInSeconds?: number;
  }): Promise<string> {
    const cleanPath = cleanObjectPath(params.storagePath);
    const ttl = Math.min(Math.max(params.expiresInSeconds ?? 7200, 60), 14400);
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.storage
      .from(this.bucket)
      .createSignedUrl(cleanPath, ttl);

    if (error || !data?.signedUrl || !isAllowedSafeAudioUrl(data.signedUrl)) {
      throw new Error(
        `Failed to sign safe Supabase audio playback URL: ${error?.message ?? "invalid host"}`
      );
    }
    return data.signedUrl;
  }

  async deleteObject(storagePath: string): Promise<void> {
    const cleanPath = cleanObjectPath(storagePath);
    const admin = createSupabaseAdminClient();
    const { error } = await admin.storage.from(this.bucket).remove([cleanPath]);
    if (error) {
      throw new Error(
        `Failed deleting Supabase audio object: ${error.message}`
      );
    }
  }
}

export class CloudflareR2AudioStorageProvider implements AudioStorageProvider {
  readonly kind = "r2" as const;

  getAllowedPublicHost(): string | null {
    const base = getServerEnv().R2_PUBLIC_BASE_URL;
    if (!base) return null;
    try {
      return new URL(base).hostname.toLowerCase();
    } catch {
      return null;
    }
  }

  private assertConfigured() {
    const env = getServerEnv();
    if (
      !env.R2_ACCOUNT_ID ||
      !env.R2_ACCESS_KEY_ID ||
      !env.R2_SECRET_ACCESS_KEY ||
      !env.R2_AUDIO_BUCKET ||
      !env.R2_PUBLIC_BASE_URL
    ) {
      throw new Error(
        "Cloudflare R2 audio storage is not configured. Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_AUDIO_BUCKET, and R2_PUBLIC_BASE_URL."
      );
    }
    return env;
  }

  async createDirectUploadUrl(): Promise<DirectUploadTarget> {
    this.assertConfigured();
    throw new Error(
      "Cloudflare R2 presigned S3 PUT signing requires enabling the R2 S3 adapter; switch AUDIO_STORAGE_PROVIDER=supabase until R2 credentials are activated."
    );
  }

  async createPlaybackUrl(params: { storagePath: string }): Promise<string> {
    const env = this.assertConfigured();
    const cleanPath = cleanObjectPath(params.storagePath);
    const base = env.R2_PUBLIC_BASE_URL!.replace(/\/+$/, "");
    const url = `${base}/${cleanPath}`;
    if (!isAllowedSafeAudioUrl(url)) {
      throw new Error(
        "R2 playback URL host failed startup allowlist validation."
      );
    }
    return url;
  }

  async deleteObject(): Promise<void> {
    this.assertConfigured();
    throw new Error("Cloudflare R2 delete adapter is not enabled yet.");
  }
}

export class BunnyAudioStorageProvider implements AudioStorageProvider {
  readonly kind = "bunny" as const;

  getAllowedPublicHost(): string | null {
    const host = getServerEnv().BUNNY_AUDIO_CDN_HOSTNAME;
    return host ? host.trim().toLowerCase() : null;
  }

  private assertConfigured() {
    const env = getServerEnv();
    if (
      !env.BUNNY_STORAGE_ZONE ||
      !env.BUNNY_STORAGE_API_KEY ||
      !env.BUNNY_AUDIO_CDN_HOSTNAME
    ) {
      throw new Error(
        "Bunny Storage is not configured. Set BUNNY_STORAGE_ZONE, BUNNY_STORAGE_API_KEY, and BUNNY_AUDIO_CDN_HOSTNAME."
      );
    }
    return env;
  }

  async createDirectUploadUrl(): Promise<DirectUploadTarget> {
    this.assertConfigured();
    throw new Error(
      "Bunny Storage direct upload is stubbed until Bunny credentials are enabled; use supabase provider as default."
    );
  }

  async createPlaybackUrl(params: { storagePath: string }): Promise<string> {
    const env = this.assertConfigured();
    const cleanPath = cleanObjectPath(params.storagePath);
    const host = env
      .BUNNY_AUDIO_CDN_HOSTNAME!.trim()
      .replace(/^https?:\/\//, "");
    const url = `https://${host}/${cleanPath}`;
    if (!isAllowedSafeAudioUrl(url)) {
      throw new Error(
        "Bunny playback URL failed startup allowlist validation."
      );
    }
    return url;
  }

  async deleteObject(): Promise<void> {
    this.assertConfigured();
    throw new Error("Bunny Storage delete adapter is not enabled yet.");
  }
}

export class ExternalCdnAudioStorageProvider implements AudioStorageProvider {
  readonly kind = "external_cdn" as const;

  getAllowedPublicHost(): string | null {
    return null;
  }

  async createDirectUploadUrl(): Promise<DirectUploadTarget> {
    throw new Error(
      "Direct upload is not supported on external_cdn sets; switch the set storage provider to supabase."
    );
  }

  async createPlaybackUrl(params: {
    storagePath: string;
    prefix?: string;
  }): Promise<string> {
    const raw = params.storagePath.trim();
    const url = /^https:\/\//i.test(raw)
      ? raw
      : params.prefix
        ? `${params.prefix.replace(/\/+$/, "")}/${raw.replace(/^\/+/, "")}`
        : raw;

    if (!isAllowedSafeAudioUrl(url)) {
      throw new Error(
        "External CDN playback URL failed startup allowlist validation."
      );
    }
    return url;
  }

  async deleteObject(): Promise<void> {
    // External CDN metadata delete only affects the database row
  }
}

export function getAudioStorageProvider(
  overrideKind?: AudioProviderKind
): AudioStorageProvider {
  const kind = overrideKind ?? getServerEnv().AUDIO_STORAGE_PROVIDER;
  if (kind === "r2") return new CloudflareR2AudioStorageProvider();
  if (kind === "bunny") return new BunnyAudioStorageProvider();
  if (kind === "external_cdn") return new ExternalCdnAudioStorageProvider();
  return new SupabaseAudioStorageProvider();
}
