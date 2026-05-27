const encoder = new TextEncoder();

function base64UrlEncode(bytes: Uint8Array) {
  return Buffer.from(bytes).toString('base64url');
}

function base64UrlEncodeJson(value: unknown) {
  return base64UrlEncode(encoder.encode(JSON.stringify(value)));
}

function base64UrlDecode(value: string) {
  return Buffer.from(value, 'base64url').toString('utf8');
}

async function hmacKey(secret: string) {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function signJwt(
  secret: string,
  payload: Record<string, unknown>,
  subject: string,
  expiresInSeconds: number
) {
  const header = { alg: 'HS256', typ: 'JWT' };
  const now = Math.floor(Date.now() / 1000);
  const body = {
    ...payload,
    sub: subject,
    iat: now,
    exp: now + expiresInSeconds,
  };

  const signingInput = `${base64UrlEncodeJson(header)}.${base64UrlEncodeJson(body)}`;
  const signature = await crypto.subtle.sign(
    'HMAC',
    await hmacKey(secret),
    encoder.encode(signingInput)
  );

  return `${signingInput}.${base64UrlEncode(new Uint8Array(signature))}`;
}

export async function verifyJwt(secret: string, token: string) {
  const parts = token.split('.');

  if (parts.length !== 3) {
    return false;
  }

  const [headerPart, payloadPart, signaturePart] = parts;

  try {
    const header = JSON.parse(base64UrlDecode(headerPart)) as { alg?: string };

    if (header.alg !== 'HS256') {
      return false;
    }

    const signingInput = `${headerPart}.${payloadPart}`;
    const verified = await crypto.subtle.verify(
      'HMAC',
      await hmacKey(secret),
      Buffer.from(signaturePart, 'base64url'),
      encoder.encode(signingInput)
    );

    if (!verified) {
      return false;
    }

    const payload = JSON.parse(base64UrlDecode(payloadPart)) as {
      exp?: number;
      sub?: string;
      [key: string]: unknown;
    };

    if (typeof payload.exp === 'number' && payload.exp <= Math.floor(Date.now() / 1000)) {
      return false;
    }

    return payload;
  } catch {
    return false;
  }
}
