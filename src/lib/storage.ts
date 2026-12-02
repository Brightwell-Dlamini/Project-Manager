import fs from 'node:fs/promises';
import path from 'node:path';

const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
const SAFE_STORAGE_NAME_RE = /^[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9]+)?$/;

let bucketReadyPromise: Promise<void> | null = null;

function getSupabaseStorageConfig(): {
  baseUrl: string;
  serviceKey: string;
  bucket: string;
} | null {
  const rawUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL)?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!rawUrl || !serviceKey) return null;

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('SUPABASE_URL is not a valid URL.');
  }

  const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  if (parsed.protocol !== 'https:' && !(isLocal && parsed.protocol === 'http:')) {
    throw new Error('SUPABASE_URL must use https://.');
  }

  const bucket = (process.env.SUPABASE_STORAGE_BUCKET?.trim() || 'task-attachments').replace(
    /[^\w-]/g,
    '',
  );

  return {
    baseUrl: parsed.origin,
    serviceKey,
    bucket: bucket || 'task-attachments',
  };
}

function assertSafeStorageName(storageName: string): string {
  const base = path.basename(storageName);
  if (base !== storageName || !SAFE_STORAGE_NAME_RE.test(base)) {
    throw new Error('Invalid attachment storage identifier');
  }
  return base;
}

async function ensureSupabaseBucket(cfg: {
  baseUrl: string;
  serviceKey: string;
  bucket: string;
}): Promise<void> {
  if (!bucketReadyPromise) {
    bucketReadyPromise = (async () => {
      const checkRes = await fetch(
        `${cfg.baseUrl}/storage/v1/bucket/${encodeURIComponent(cfg.bucket)}`,
        {
          headers: {
            Authorization: `Bearer ${cfg.serviceKey}`,
            apikey: cfg.serviceKey,
          },
        },
      );
      if (checkRes.ok) return;

      const createRes = await fetch(`${cfg.baseUrl}/storage/v1/bucket`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.serviceKey}`,
          apikey: cfg.serviceKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          id: cfg.bucket,
          name: cfg.bucket,
          public: false,
        }),
      });
      if (!createRes.ok && createRes.status !== 409) {
        const text = await createRes.text().catch(() => '');
        bucketReadyPromise = null;
        throw new Error(`Failed to initialize Supabase Storage bucket: ${text || createRes.status}`);
      }
    })();
  }
  return bucketReadyPromise;
}

export async function saveAttachmentBuffer(params: {
  storageName: string;
  buffer: Buffer;
  mimeType: string;
}): Promise<void> {
  const safeName = assertSafeStorageName(params.storageName);
  const supabase = getSupabaseStorageConfig();

  if (supabase) {
    await ensureSupabaseBucket(supabase);
    const res = await fetch(
      `${supabase.baseUrl}/storage/v1/object/${encodeURIComponent(supabase.bucket)}/${encodeURIComponent(safeName)}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${supabase.serviceKey}`,
          apikey: supabase.serviceKey,
          'Content-Type': params.mimeType || 'application/octet-stream',
          'x-upsert': 'true',
        },
        body: new Uint8Array(params.buffer),
      },
    );
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Supabase Storage upload failed: ${errText || res.status}`);
    }
    return;
  }

  if (process.env.VERCEL) {
    throw new Error(
      'File attachments on Vercel require SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to be set.',
    );
  }

  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  const resolvedPath = path.resolve(UPLOAD_DIR, safeName);
  if (!resolvedPath.startsWith(UPLOAD_DIR + path.sep)) {
    throw new Error('Invalid file path');
  }
  await fs.writeFile(resolvedPath, params.buffer);
}

export async function readAttachmentBuffer(storageName: string): Promise<Buffer | null> {
  const safeName = assertSafeStorageName(storageName);
  const supabase = getSupabaseStorageConfig();

  if (supabase) {
    const res = await fetch(
      `${supabase.baseUrl}/storage/v1/object/${encodeURIComponent(supabase.bucket)}/${encodeURIComponent(safeName)}`,
      {
        headers: {
          Authorization: `Bearer ${supabase.serviceKey}`,
          apikey: supabase.serviceKey,
        },
      },
    );
    if (res.status === 404 || res.status === 400) {
      return null;
    }
    if (!res.ok) {
      throw new Error(`Supabase Storage download failed (${res.status})`);
    }
    const arrayBuf = await res.arrayBuffer();
    return Buffer.from(arrayBuf);
  }

  const resolvedPath = path.resolve(UPLOAD_DIR, safeName);
  if (!resolvedPath.startsWith(UPLOAD_DIR + path.sep)) {
    throw new Error('Invalid file path');
  }
  try {
    return await fs.readFile(resolvedPath);
  } catch {
    return null;
  }
}

export async function deleteAttachmentObject(storageName: string): Promise<void> {
  const safeName = assertSafeStorageName(storageName);
  const supabase = getSupabaseStorageConfig();

  if (supabase) {
    await fetch(
      `${supabase.baseUrl}/storage/v1/object/${encodeURIComponent(supabase.bucket)}`,
      {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${supabase.serviceKey}`,
          apikey: supabase.serviceKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ prefixes: [safeName] }),
      },
    ).catch(() => {});
    return;
  }

  const resolvedPath = path.resolve(UPLOAD_DIR, safeName);
  if (resolvedPath.startsWith(UPLOAD_DIR + path.sep)) {
    await fs.unlink(resolvedPath).catch(() => {});
  }
}
