const DEFAULT_FRONTEND_ORIGIN = 'http://localhost:5173';

export function getFrontendOrigin(): string {
  const value = process.env.FRONTEND_ORIGIN?.trim();

  if (!value) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(
        'FRONTEND_ORIGIN is required in production',
      );
    }

    return DEFAULT_FRONTEND_ORIGIN;
  }

  const url = new URL(value);

  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.origin !== value
  ) {
    throw new Error(
      'FRONTEND_ORIGIN must be a valid HTTP(S) origin',
    );
  }

  return value;
}

export function getServerPort(): number {
  const value = process.env.PORT ?? '3000';
  const port = Number(value);

  if (
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  ) {
    throw new Error('PORT must be between 1 and 65535');
  }

  return port;
}
