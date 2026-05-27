import { verifyJwt } from '../jwt';

export function invalidJwt() {
  return { status: 401, error: 'Invalid JWT' };
}

export function forbidden(message = 'Forbidden') {
  return { status: 403, error: message };
}

export function notFound(message = 'Not Found') {
  return { status: 404, error: message };
}

export function badRequest(message = 'Bad Request') {
  return { status: 400, error: message };
}

export async function getCurrentUserId(jwtSecret: string, authorization?: string) {
  if (!authorization?.startsWith('Bearer ')) {
    return null;
  }

  const payload = await verifyJwt(jwtSecret, authorization.slice(7));
  if (!payload || typeof payload !== 'object') {
    return null;
  }

  const userId = typeof payload.sub === 'string' ? Number(payload.sub) : Number.NaN;

  if (!payload || !Number.isInteger(userId)) {
    return null;
  }

  return userId;
}
