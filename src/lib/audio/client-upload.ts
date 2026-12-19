import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const TUS_CHUNK_SIZE = 5 * 1024 * 1024; // 5 MB chunks (safe < 6 MB threshold)
const RESUMABLE_THRESHOLD_BYTES = 6 * 1024 * 1024; // Use TUS for >= 6 MB files

function encodeBase64Utf8(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]!);
  }
  return btoa(bin);
}

/**
 * Uploads a single audio file to a signed URL with real progress callbacks,
 * or via Supabase TUS resumable protocol when size >= 6 MB and an endpoint is provided.
 */
export async function uploadAudioFileWithProgress(params: {
  file: File;
  mimeType: string;
  uploadUrl: string;
  resumableEndpoint?: string;
  storagePath: string;
  bucket?: string;
  onProgress: (percent: number) => void;
}): Promise<void> {
  const {
    file,
    mimeType,
    uploadUrl,
    resumableEndpoint,
    storagePath,
    bucket = "recitation-audio",
    onProgress,
  } = params;

  if (resumableEndpoint && file.size >= RESUMABLE_THRESHOLD_BYTES) {
    const supabase = createSupabaseBrowserClient();
    const sessionRes = supabase ? await supabase.auth.getSession() : null;
    const accessToken = sessionRes?.data.session?.access_token;

    if (accessToken) {
      await uploadViaTus({
        file,
        mimeType,
        endpoint: resumableEndpoint,
        accessToken,
        bucket,
        objectName: storagePath,
        onProgress,
      });
      return;
    }
  }

  await uploadViaSignedPutWithProgress(file, mimeType, uploadUrl, onProgress);
}

async function uploadViaSignedPutWithProgress(
  file: File,
  mimeType: string,
  uploadUrl: string,
  onProgress: (percent: number) => void
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", uploadUrl, true);
    xhr.setRequestHeader("Content-Type", mimeType);

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        onProgress(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve();
      } else {
        reject(new Error(`HTTP ${xhr.status}`));
      }
    };
    xhr.onerror = () => reject(new Error("تعذر الاتصال بخادم التخزين."));
    xhr.send(file);
  });
}

async function uploadViaTus(params: {
  file: File;
  mimeType: string;
  endpoint: string;
  accessToken: string;
  bucket: string;
  objectName: string;
  onProgress: (percent: number) => void;
}): Promise<void> {
  const {
    file,
    mimeType,
    endpoint,
    accessToken,
    bucket,
    objectName,
    onProgress,
  } = params;

  const metadata = [
    `bucketName ${encodeBase64Utf8(bucket)}`,
    `objectName ${encodeBase64Utf8(objectName)}`,
    `contentType ${encodeBase64Utf8(mimeType)}`,
    `cacheControl ${encodeBase64Utf8("3600")}`,
  ].join(",");

  const createRes = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Tus-Resumable": "1.0.0",
      "Upload-Length": String(file.size),
      "Upload-Metadata": metadata,
      "x-upsert": "true",
    },
  });

  if (!createRes.ok) {
    throw new Error(`TUS create failed (${createRes.status})`);
  }

  const location = createRes.headers.get("Location");
  if (!location) {
    throw new Error("TUS endpoint did not return Location header");
  }
  const uploadTarget = location.startsWith("http")
    ? location
    : new URL(location, endpoint).toString();

  let offset = 0;
  while (offset < file.size) {
    const chunkEnd = Math.min(offset + TUS_CHUNK_SIZE, file.size);
    const chunk = file.slice(offset, chunkEnd);

    const patchRes = await fetch(uploadTarget, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Tus-Resumable": "1.0.0",
        "Upload-Offset": String(offset),
        "Content-Type": "application/offset+octet-stream",
      },
      body: chunk,
    });

    if (!patchRes.ok) {
      throw new Error(`TUS chunk failed at ${offset} (${patchRes.status})`);
    }

    const returnedOffset = Number(
      patchRes.headers.get("Upload-Offset") ?? chunkEnd
    );
    offset = Number.isFinite(returnedOffset) ? returnedOffset : chunkEnd;
    onProgress(Math.min(100, Math.round((offset / file.size) * 100)));
  }
}

/**
 * Runs async tasks across an array with bounded concurrency.
 */
export async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  const limit = Math.max(1, Math.min(concurrency, items.length || 1));
  let cursor = 0;

  async function next() {
    while (cursor < items.length) {
      const idx = cursor++;
      const item = items[idx];
      if (item !== undefined) {
        await worker(item);
      }
    }
  }

  await Promise.all(Array.from({ length: limit }, () => next()));
}
