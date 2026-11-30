const DEFAULT_API_URL = 'http://localhost:3000';

function normalizeUrl(value: string): string {
  return value.replace(/\/+$/, '');
}

export const API_URL = normalizeUrl(
  import.meta.env.VITE_API_URL || DEFAULT_API_URL,
);

function getWebSocketUrl(): string {
  const configured = import.meta.env.VITE_WS_URL;

  if (configured) {
    return normalizeUrl(configured);
  }

  const api = new URL(API_URL);

  api.protocol =
    api.protocol === 'https:' ? 'wss:' : 'ws:';

  api.pathname = '/ws';
  api.search = '';
  api.hash = '';

  return api.toString();
}

export const WS_URL = getWebSocketUrl();
