import dns from 'node:dns';
import dnsPromises from 'node:dns/promises';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Client, Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

// Ensure Node prefers IPv4 over IPv6 when resolving dual-stack database hosts (e.g., Supabase Pooler)
dns.setDefaultResultOrder('ipv4first');

const COMMON_SUPABASE_REGIONS = [
  'eu-west-1',
  'eu-west-2',
  'eu-central-1',
  'us-east-1',
  'us-east-2',
  'us-west-1',
  'us-west-2',
  'ap-southeast-1',
  'ap-southeast-2',
  'ap-northeast-1',
  'ap-south-1',
  'sa-east-1',
  'ca-central-1',
  'eu-north-1',
  'eu-west-3',
] as const;

declare global {
  var _postgresPool: Pool | undefined;
  var _resolvedPoolConfig: PoolConfig | undefined;
  var _resolvedDatabaseUrlSource: string | undefined;
  var _poolResolutionPromise: Promise<void> | undefined;
}

function isPlaceholderDatabaseUrl(url: string): boolean {
  return (
    url.includes('[PROJECT_REF]') ||
    url.includes('[PASSWORD]') ||
    url.includes('[YOUR-PASSWORD]') ||
    url.includes('YOUR-PASSWORD') ||
    url.includes('YOUR_PASSWORD') ||
    url.includes('[REGION]') ||
    url.includes('MY_')
  );
}

function shouldUseSsl(host: string): boolean {
  if (process.env.DATABASE_SSL === 'false') return false;
  if (process.env.DATABASE_SSL === 'true') return true;
  const normalized = host.trim().toLowerCase();
  return normalized !== 'localhost' && normalized !== '127.0.0.1' && !normalized.startsWith('/');
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function extractRawPassword(rawUrl: string): string | null {
  const uriMatch = rawUrl.match(
    /^postgres(?:ql)?:\/\/([\s\S]+?)@([a-zA-Z0-9.-]+)(?::(\d+))?(?:\/([^?#]*))?(?:\?[\s\S]*)?$/,
  );
  if (!uriMatch) return null;
  const userInfo = uriMatch[1];
  const colonIdx = userInfo.indexOf(':');
  return colonIdx === -1 ? null : userInfo.slice(colonIdx + 1);
}

function buildPoolConfigFromUrl(rawUrl: string, isServerless: boolean): PoolConfig {
  let host = '';
  let port = 5432;
  let database = 'postgres';
  let user = 'postgres';
  let password = '';

  const uriMatch = rawUrl.match(
    /^postgres(?:ql)?:\/\/([\s\S]+?)@([a-zA-Z0-9.-]+)(?::(\d+))?(?:\/([^?#]*))?(?:\?[\s\S]*)?$/,
  );
  if (uriMatch) {
    const [, userInfo, matchedHost, matchedPort, matchedDb] = uriMatch;
    const colonIdx = userInfo.indexOf(':');
    if (colonIdx === -1) {
      user = safeDecode(userInfo || 'postgres');
    } else {
      user = safeDecode(userInfo.slice(0, colonIdx) || 'postgres');
      password = safeDecode(userInfo.slice(colonIdx + 1));
    }
    host = matchedHost;
    port = matchedPort ? Number(matchedPort) : 5432;
    database = safeDecode(matchedDb || '') || 'postgres';
  } else {
    const parsed = new URL(rawUrl);
    host = parsed.hostname;
    port = parsed.port ? Number(parsed.port) : 5432;
    database = safeDecode(parsed.pathname.replace(/^\//, '')) || 'postgres';
    user = safeDecode(parsed.username || 'postgres');
    password = safeDecode(parsed.password || '');
  }

  return {
    host,
    port,
    user,
    password,
    database,
    ssl: shouldUseSsl(host) ? { rejectUnauthorized: false } : false,
    max: isServerless ? 3 : 10,
    idleTimeoutMillis: isServerless ? 10000 : 30000,
    connectionTimeoutMillis: 15000,
    allowExitOnIdle: isServerless,
  };
}

function ipv6ToBigInt(ip: string): bigint | null {
  try {
    const clean = ip.split('%')[0];
    const parts = clean.split('::');
    if (parts.length > 2) return null;
    const left = parts[0] ? parts[0].split(':') : [];
    const right = parts[1] ? parts[1].split(':') : [];
    const missing = 8 - left.length - right.length;
    if (missing < 0) return null;
    const full = [...left, ...Array<string>(missing).fill('0'), ...right];
    return full.reduce((acc, h) => (acc << 16n) + BigInt(parseInt(h || '0', 16)), 0n);
  } catch {
    return null;
  }
}

async function detectAwsRegionsFromIpv6(ipv6: string): Promise<string[]> {
  const target = ipv6ToBigInt(ipv6);
  if (target === null) return [];

  try {
    const res = await fetch('https://ip-ranges.amazonaws.com/ip-ranges.json', {
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      ipv6_prefixes?: Array<{ ipv6_prefix: string; region: string }>;
    };

    const regions = new Set<string>();
    for (const entry of data.ipv6_prefixes ?? []) {
      const [net, prefixStr] = entry.ipv6_prefix.split('/');
      const prefixLen = Number(prefixStr);
      if (!net || Number.isNaN(prefixLen)) continue;
      const netInt = ipv6ToBigInt(net);
      if (netInt === null) continue;
      const shift = BigInt(128 - prefixLen);
      if ((netInt >> shift) === (target >> shift) && entry.region) {
        regions.add(entry.region);
      }
    }
    return Array.from(regions);
  } catch {
    return [];
  }
}

function isIpConnectivityError(err: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = err;
  while (current && typeof current === 'object' && !seen.has(current)) {
    seen.add(current);
    const e = current as { code?: string; message?: string; cause?: unknown };
    const code = e.code ?? '';
    const msg = (e.message ?? '').toLowerCase();
    if (
      code === 'ECONNREFUSED' ||
      code === 'ENETUNREACH' ||
      code === 'EHOSTUNREACH' ||
      code === 'ETIMEDOUT' ||
      msg.includes('econnrefused') ||
      msg.includes('enetunreach')
    ) {
      return true;
    }
    current = e.cause;
  }
  return false;
}

function isPasswordAuthError(err: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = err;
  while (current && typeof current === 'object' && !seen.has(current)) {
    seen.add(current);
    const e = current as { code?: string; message?: string; cause?: unknown };
    const msg = (e.message ?? '').toLowerCase();
    if (e.code === '28P01' || msg.includes('password authentication failed')) {
      return true;
    }
    current = e.cause;
  }
  return false;
}

async function probePostgresCandidate(config: PoolConfig): Promise<'ok' | 'auth_failed' | 'other'> {
  const client = new Client({
    ...config,
    connectionTimeoutMillis: 4500,
  });
  try {
    await client.connect();
    await client.query('SELECT 1');
    return 'ok';
  } catch (err) {
    if (isPasswordAuthError(err)) {
      return 'auth_failed';
    }
    return 'other';
  } finally {
    await client.end().catch(() => {});
  }
}

export function getActiveDatabaseUrl(): string | null {
  let raw = process.env.DATABASE_URL?.trim();
  if (!raw) return null;
  if (
    (raw.startsWith('"') && raw.endsWith('"')) ||
    (raw.startsWith("'") && raw.endsWith("'"))
  ) {
    raw = raw.slice(1, -1).trim();
  }
  if (!raw || isPlaceholderDatabaseUrl(raw)) return null;
  return raw;
}

export const createPool = () => {
  if (!global._postgresPool) {
    if (global._resolvedPoolConfig) {
      global._postgresPool = new Pool(global._resolvedPoolConfig);
    } else {
      const databaseUrl = getActiveDatabaseUrl();
      const isServerless = Boolean(process.env.VERCEL);

      if (databaseUrl) {
        global._postgresPool = new Pool(buildPoolConfigFromUrl(databaseUrl, isServerless));
      } else {
        global._postgresPool = new Pool({
          host: process.env.SQL_HOST,
          user: process.env.SQL_USER,
          password: process.env.SQL_PASSWORD,
          database: process.env.SQL_DB_NAME,
          max: isServerless ? 3 : 10,
          idleTimeoutMillis: isServerless ? 10000 : 30000,
          connectionTimeoutMillis: 15000,
          allowExitOnIdle: isServerless,
        });
      }
    }

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

export const pool = createPool();

function getSupabaseProjectRefFromEnv(): string | null {
  const supaUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const match = supaUrl.match(/^https?:\/\/([a-z0-9-]+)\.supabase\.co/i);
  return match ? match[1] : null;
}

async function tryRecoverAuthCandidate(
  candidate: PoolConfig,
  databaseUrl: string,
): Promise<PoolConfig | null> {
  const passwordCandidates = new Set<string>();
  const rawPw = extractRawPassword(databaseUrl);
  if (rawPw && rawPw !== candidate.password) {
    passwordCandidates.add(rawPw);
  }
  const currentPw = String(candidate.password ?? '');
  if (currentPw.startsWith('[') && currentPw.endsWith(']') && currentPw.length > 2) {
    passwordCandidates.add(currentPw.slice(1, -1));
  }
  if (rawPw && rawPw.startsWith('[') && rawPw.endsWith(']') && rawPw.length > 2) {
    passwordCandidates.add(safeDecode(rawPw.slice(1, -1)));
  }

  for (const altPassword of passwordCandidates) {
    const altCandidate: PoolConfig = { ...candidate, password: altPassword };
    if ((await probePostgresCandidate(altCandidate)) === 'ok') {
      return altCandidate;
    }
  }
  return null;
}

export async function ensureDatabasePoolReady(): Promise<void> {
  const databaseUrl = getActiveDatabaseUrl();
  if (!databaseUrl) return;

  if (global._resolvedPoolConfig && global._resolvedDatabaseUrlSource === databaseUrl) {
    Object.assign(pool.options, global._resolvedPoolConfig);
    return;
  }

  if (global._resolvedDatabaseUrlSource !== databaseUrl) {
    global._resolvedPoolConfig = undefined;
    global._poolResolutionPromise = undefined;
  }

  if (!global._poolResolutionPromise) {
    global._poolResolutionPromise = (async () => {
      const isServerless = Boolean(process.env.VERCEL);
      const baseConfig = buildPoolConfigFromUrl(databaseUrl, isServerless);
      const host = baseConfig.host ?? '';
      const directMatch = host.match(/^db\.([a-z0-9-]+)\.supabase\.co$/i);
      if (!directMatch) {
        const directPoolerStatus = await probePostgresCandidate(baseConfig);
        if (directPoolerStatus === 'auth_failed') {
          const recovered = await tryRecoverAuthCandidate(baseConfig, databaseUrl);
          if (recovered) {
            global._resolvedPoolConfig = recovered;
            global._resolvedDatabaseUrlSource = databaseUrl;
            Object.assign(pool.options, recovered);
            return;
          }
        } else if (
          directPoolerStatus === 'other' &&
          host.endsWith('.pooler.supabase.com') &&
          baseConfig.user &&
          !baseConfig.user.includes('.')
        ) {
          const envRef = getSupabaseProjectRefFromEnv();
          if (envRef) {
            const withRef: PoolConfig = { ...baseConfig, user: `${baseConfig.user}.${envRef}` };
            const refStatus = await probePostgresCandidate(withRef);
            if (refStatus === 'ok') {
              global._resolvedPoolConfig = withRef;
              global._resolvedDatabaseUrlSource = databaseUrl;
              Object.assign(pool.options, withRef);
              return;
            }
            if (refStatus === 'auth_failed') {
              const recovered = await tryRecoverAuthCandidate(withRef, databaseUrl);
              const finalCfg = recovered ?? withRef;
              global._resolvedPoolConfig = finalCfg;
              global._resolvedDatabaseUrlSource = databaseUrl;
              Object.assign(pool.options, finalCfg);
              return;
            }
          }
        }

        global._resolvedPoolConfig = baseConfig;
        global._resolvedDatabaseUrlSource = databaseUrl;
        Object.assign(pool.options, baseConfig);
        return;
      }

      const projectRef = directMatch[1];

      let addrs: Array<{ address: string; family: number }> = [];
      try {
        addrs = await dnsPromises.lookup(host, { all: true });
      } catch {
        // Ignore DNS error and let standard connection attempt run
      }

      const hasIpv4 = addrs.some((a) => a.family === 4);
      if (hasIpv4) {
        global._resolvedPoolConfig = baseConfig;
        global._resolvedDatabaseUrlSource = databaseUrl;
        return;
      }

      // Test direct connection briefly in case IPv6 works in this environment
      const directStatus = await probePostgresCandidate(baseConfig);
      if (directStatus === 'ok') {
        global._resolvedPoolConfig = baseConfig;
        global._resolvedDatabaseUrlSource = databaseUrl;
        return;
      }
      if (directStatus === 'auth_failed') {
        global._resolvedPoolConfig = baseConfig;
        global._resolvedDatabaseUrlSource = databaseUrl;
        return;
      }

      // Direct host is unreachable over IPv6; automatically switch to Supabase IPv4 Pooler
      const ipv6Addr = addrs.find((a) => a.family === 6)?.address;
      const detectedRegions = ipv6Addr ? await detectAwsRegionsFromIpv6(ipv6Addr) : [];
      const regionOrder = Array.from(
        new Set([...detectedRegions, ...COMMON_SUPABASE_REGIONS]),
      );

      const baseUser = baseConfig.user || 'postgres';
      const poolerUser = baseUser.includes('.') ? baseUser : `${baseUser}.${projectRef}`;

      for (const region of regionOrder) {
        const candidates: PoolConfig[] = [];
        for (const cluster of ['aws-0', 'aws-1']) {
          const poolerHost = `${cluster}-${region}.pooler.supabase.com`;
          // Prefer transaction pooler (6543) for serverless/concurrency, fallback to session pooler (5432)
          candidates.push(
            {
              ...baseConfig,
              host: poolerHost,
              port: 6543,
              user: poolerUser,
              ssl: { rejectUnauthorized: false },
            },
            {
              ...baseConfig,
              host: poolerHost,
              port: 5432,
              user: poolerUser,
              ssl: { rejectUnauthorized: false },
            },
          );
        }

        const results = await Promise.all(
          candidates.map(async (candidate) => ({
            candidate,
            status: await probePostgresCandidate(candidate),
          })),
        );

        const winner = results.find((r) => r.status === 'ok');
        if (winner) {
          global._resolvedPoolConfig = winner.candidate;
          global._resolvedDatabaseUrlSource = databaseUrl;
          Object.assign(pool.options, winner.candidate);
          console.info(
            `Resolved IPv6-only Supabase host to IPv4 pooler ${winner.candidate.host}:${winner.candidate.port}.`,
          );
          return;
        }

        const authFailure = results.find((r) => r.status === 'auth_failed');
        if (authFailure) {
          const recovered = await tryRecoverAuthCandidate(authFailure.candidate, databaseUrl);
          if (recovered) {
            global._resolvedPoolConfig = recovered;
            global._resolvedDatabaseUrlSource = databaseUrl;
            Object.assign(pool.options, recovered);
            console.info(
              `Resolved IPv6-only Supabase host to IPv4 pooler ${recovered.host}:${recovered.port}.`,
            );
            return;
          }

          global._resolvedPoolConfig = authFailure.candidate;
          global._resolvedDatabaseUrlSource = databaseUrl;
          Object.assign(pool.options, authFailure.candidate);
          return;
        }
      }

      // Allow future retries if resolution didn't find a reachable host yet
      global._poolResolutionPromise = undefined;
    })();
  }

  try {
    await global._poolResolutionPromise;
  } catch (err) {
    if (isIpConnectivityError(err)) {
      global._poolResolutionPromise = undefined;
    }
    throw err;
  }
}

export function describeDatabaseError(cause: unknown): string {
  const seen = new Set<unknown>();
  let current: unknown = cause;

  while (current && typeof current === 'object' && !seen.has(current)) {
    seen.add(current);
    const err = current as { code?: string; message?: string; cause?: unknown };
    const code = err.code ?? '';
    const msg = (err.message ?? '').toLowerCase();

    if (msg.includes('tenant or user not found') || msg.includes('tenant/user')) {
      return 'Supabase Pooler rejected the project tenant or username. Use username format postgres.<project_ref> from the Supabase Connect panel in DATABASE_URL.';
    }
    if (
      code === '28P01' ||
      code === '28000' ||
      msg.includes('password authentication failed')
    ) {
      return 'Database password rejected by Supabase. Reset or copy your database password in Supabase Dashboard (Project Settings → Database) and update DATABASE_URL in Settings → Secrets.';
    }
    if (
      code === 'ECONNREFUSED' ||
      code === 'ENETUNREACH' ||
      code === 'EHOSTUNREACH' ||
      code === 'ETIMEDOUT' ||
      code === 'ENOTFOUND' ||
      msg.includes('econnrefused') ||
      msg.includes('enetunreach')
    ) {
      return 'Cannot reach the PostgreSQL server. On Supabase, use the IPv4-compatible Session or Transaction Pooler URL (*.pooler.supabase.com) instead of the IPv6-only Direct host (db.*.supabase.co).';
    }
    if (code === '42P01' || msg.includes('does not exist')) {
      return 'Database schema is not initialized yet. Run supabase/schema.sql in Supabase SQL Editor.';
    }
    current = err.cause;
  }

  return 'Database operation failed. Please try again.';
}

export const db = drizzle(pool, { schema });
