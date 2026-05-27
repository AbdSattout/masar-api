import type { TelegramClaims } from './db';

type OpenIdConfiguration = {
  issuer: string;
  jwks_uri: string;
};

type JwkSet = {
  keys: JsonWebKey[];
};

const discoveryUrl = 'https://oauth.telegram.org/.well-known/openid-configuration';
const expectedIssuer = 'https://oauth.telegram.org';
let discoveryPromise: Promise<OpenIdConfiguration> | null = null;
let jwksCache = new Map<string, Promise<JwkSet>>();

async function getDiscovery() {
  discoveryPromise ??= fetch(discoveryUrl).then(async (response) => {
    if (!response.ok) {
      throw new Error('Unable to load Telegram discovery document');
    }

    return (await response.json()) as OpenIdConfiguration;
  });

  return discoveryPromise;
}

async function getJwks(jwksUri: string) {
  if (!jwksCache.has(jwksUri)) {
    jwksCache.set(
      jwksUri,
      fetch(jwksUri).then(async (response) => {
        if (!response.ok) {
          throw new Error('Unable to load Telegram JWKS');
        }

        return (await response.json()) as JwkSet;
      })
    );
  }

  return jwksCache.get(jwksUri)!;
}

function decodeBase64Url(input: string) {
  return JSON.parse(Buffer.from(input, 'base64url').toString('utf8')) as Record<string, unknown>;
}

async function importKey(jwk: JsonWebKey, alg: string) {
  if (alg !== 'RS256') {
    return null;
  }

  return crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );
}

export async function verifyTelegramIdToken(
  idToken: string,
  clientId: string
): Promise<TelegramClaims | null> {
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    return null;
  }

  try {
    const [headerPart, payloadPart, signaturePart] = parts;
    const header = decodeBase64Url(headerPart) as { alg?: string; kid?: string };
    const discovery = await getDiscovery();
    const jwks = await getJwks(discovery.jwks_uri);
    const jwk = jwks.keys.find((key) => key.kid === header.kid) ?? jwks.keys[0];

    if (!header.alg || !jwk || discovery.issuer !== expectedIssuer) {
      return null;
    }

    const key = await importKey(jwk, header.alg);
    if (!key) {
      return null;
    }

    const verified = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      key,
      Buffer.from(signaturePart, 'base64url'),
      new TextEncoder().encode(`${headerPart}.${payloadPart}`)
    );

    if (!verified) {
      return null;
    }

    const payload = decodeBase64Url(payloadPart) as {
      iss?: string;
      aud?: string | string[];
      exp?: number;
      sub?: string;
      name?: string;
      picture?: string;
    };

    const audienceMatches =
      typeof payload.aud === 'string'
        ? payload.aud === clientId
        : Array.isArray(payload.aud)
          ? payload.aud.includes(clientId)
          : false;

    if (
      payload.iss !== discovery.issuer ||
      !audienceMatches ||
      typeof payload.exp !== 'number' ||
      payload.exp <= Math.floor(Date.now() / 1000) ||
      typeof payload.sub !== 'string' ||
      typeof payload.name !== 'string' ||
      typeof payload.picture !== 'string'
    ) {
      return null;
    }

    return {
      id: payload.sub,
      name: payload.name,
      picture: payload.picture,
    };
  } catch {
    return null;
  }
}
