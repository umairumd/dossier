import { createHash, createHmac } from "node:crypto";

// Signed links for S3-compatible storage (Cloudflare R2), written out by
// hand so the app needs no storage SDK. A signed link lets whoever holds it
// do one thing to one object for a short time: upload it, open it or delete
// it. The secret key never leaves the server.
//
// This is AWS Signature Version 4 in its "presigned URL" form. Pure, and
// checked against AWS's published example in scripts/check-rules.ts.

export interface SigningKeys {
  accessKeyId: string;
  secretAccessKey: string;
}

export interface PresignInput {
  method: "GET" | "PUT" | "HEAD" | "DELETE";
  /** e.g. "<account>.r2.cloudflarestorage.com" */
  host: string;
  /** Starts with "/": "/<bucket>/<key>". Not yet encoded. */
  path: string;
  /** "auto" for R2. */
  region: string;
  expiresSeconds: number;
  /** Extra signed query values, e.g. response-content-disposition. */
  query?: Record<string, string>;
  /** Headers the request must carry exactly, e.g. content-type on an upload. */
  headers?: Record<string, string>;
  now?: Date;
}

/** RFC 3986 encoding, as the signature requires. */
function encode(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function hmac(key: Buffer | string, value: string): Buffer {
  return createHmac("sha256", key).update(value).digest();
}

export function presignUrl(keys: SigningKeys, input: PresignInput): string {
  const now = input.now ?? new Date();
  const stamp = now
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, ""); // 20130524T000000Z
  const day = stamp.slice(0, 8);
  const scope = `${day}/${input.region}/s3/aws4_request`;

  const headers: Record<string, string> = { host: input.host };
  for (const [name, value] of Object.entries(input.headers ?? {})) {
    headers[name.toLowerCase()] = value.trim().replace(/\s+/g, " ");
  }
  const signedNames = Object.keys(headers).sort();
  const signedHeaders = signedNames.join(";");

  const query: Record<string, string> = {
    ...(input.query ?? {}),
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${keys.accessKeyId}/${scope}`,
    "X-Amz-Date": stamp,
    "X-Amz-Expires": String(input.expiresSeconds),
    "X-Amz-SignedHeaders": signedHeaders,
  };
  const canonicalQuery = Object.keys(query)
    .sort()
    .map((name) => `${encode(name)}=${encode(query[name])}`)
    .join("&");
  const canonicalPath = input.path.split("/").map(encode).join("/");

  const canonicalRequest = [
    input.method,
    canonicalPath,
    canonicalQuery,
    ...signedNames.map((name) => `${name}:${headers[name]}`),
    "",
    signedHeaders,
    "UNSIGNED-PAYLOAD",
  ].join("\n");

  const stringToSign = [
    "AWS4-HMAC-SHA256",
    stamp,
    scope,
    createHash("sha256").update(canonicalRequest).digest("hex"),
  ].join("\n");

  const signingKey = hmac(
    hmac(hmac(hmac(`AWS4${keys.secretAccessKey}`, day), input.region), "s3"),
    "aws4_request",
  );
  const signature = createHmac("sha256", signingKey)
    .update(stringToSign)
    .digest("hex");

  return `https://${input.host}${canonicalPath}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}
