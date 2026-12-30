/** Best-effort per-instance limits for the public MCP endpoint. */

export const MCP_MAX_BODY_BYTES = 32_768;
export const MCP_RATE_LIMIT_PER_MINUTE = 60;
export const MCP_RATE_LIMIT_PER_HOUR = 600;
export const MCP_RATE_LIMIT_WINDOW_MS = 60_000;
export const MCP_RATE_LIMIT_HOUR_MS = 3_600_000;
export const MCP_RATE_LIMIT_MAX_KEYS = 5_000;

type Bucket = {
  minuteStart: number;
  minuteCount: number;
  hourStart: number;
  hourCount: number;
  lastSeen: number;
};

const buckets = new Map<string, Bucket>();

function jsonRpcError(status: number, message: string, extraHeaders?: HeadersInit): Response {
  return new Response(JSON.stringify({
    jsonrpc: "2.0",
    error: { code: -32000, message },
    id: null,
  }), {
    status,
    headers: { "content-type": "application/json", ...extraHeaders },
  });
}

function clientIp(request: Request): string {
  const headers = request.headers;
  const vercel = headers.get("x-vercel-forwarded-for");
  if (vercel) return vercel.split(",")[0]!.trim() || "unknown";
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim() || "unknown";
  const realIp = headers.get("x-real-ip");
  if (realIp) return realIp.trim() || "unknown";
  return "unknown";
}

function prune(now: number) {
  for (const [key, bucket] of buckets) {
    if (now - bucket.hourStart >= MCP_RATE_LIMIT_HOUR_MS) buckets.delete(key);
  }
  if (buckets.size < MCP_RATE_LIMIT_MAX_KEYS) return;
  const oldest = [...buckets.entries()].sort((a, b) => a[1].lastSeen - b[1].lastSeen);
  const drop = buckets.size - MCP_RATE_LIMIT_MAX_KEYS + 1;
  for (let i = 0; i < drop && i < oldest.length; i++) buckets.delete(oldest[i]![0]);
}

function retryAfterSeconds(bucket: Bucket, now: number): number {
  const waits: number[] = [];
  if (bucket.minuteCount >= MCP_RATE_LIMIT_PER_MINUTE) {
    waits.push(Math.ceil((bucket.minuteStart + MCP_RATE_LIMIT_WINDOW_MS - now) / 1000));
  }
  if (bucket.hourCount >= MCP_RATE_LIMIT_PER_HOUR) {
    waits.push(Math.ceil((bucket.hourStart + MCP_RATE_LIMIT_HOUR_MS - now) / 1000));
  }
  return Math.max(1, ...waits);
}

/** Returns a 413/429 Response when the request should stop, otherwise null. */
export function guardMcpRequest(request: Request): Response | null {
  const lengthHeader = request.headers.get("content-length");
  if (lengthHeader) {
    const length = Number(lengthHeader);
    if (Number.isFinite(length) && length > MCP_MAX_BODY_BYTES) {
      return jsonRpcError(413, `Request body too large (max ${MCP_MAX_BODY_BYTES} bytes)`);
    }
  }

  const now = Date.now();
  const key = clientIp(request);
  let bucket = buckets.get(key);
  if (!bucket || now - bucket.hourStart >= MCP_RATE_LIMIT_HOUR_MS) {
    if (!bucket && buckets.size >= MCP_RATE_LIMIT_MAX_KEYS) prune(now);
    bucket = { minuteStart: now, minuteCount: 0, hourStart: now, hourCount: 0, lastSeen: now };
    buckets.set(key, bucket);
  } else if (now - bucket.minuteStart >= MCP_RATE_LIMIT_WINDOW_MS) {
    bucket.minuteStart = now;
    bucket.minuteCount = 0;
  }

  if (bucket.minuteCount >= MCP_RATE_LIMIT_PER_MINUTE || bucket.hourCount >= MCP_RATE_LIMIT_PER_HOUR) {
    const retry = retryAfterSeconds(bucket, now);
    return jsonRpcError(429, `Rate limit: try again in ${retry} s`, { "Retry-After": String(retry) });
  }

  bucket.minuteCount += 1;
  bucket.hourCount += 1;
  bucket.lastSeen = now;
  return null;
}
