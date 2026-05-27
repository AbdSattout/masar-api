export function now() {
  return Date.now();
}

export function normalizeSlug(value: string) {
  const slug = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');

  return slug || 'item';
}

export function parseBoolean(value: number) {
  return value === 1;
}

export function parseOptions(value: string) {
  return JSON.parse(value) as string[];
}
