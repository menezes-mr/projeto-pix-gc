import axios from 'axios';

export function resolveApiBaseUrl(): string {
  const configuredUrl = process.env.NEXT_PUBLIC_API_URL?.trim();

  if (
    configuredUrl &&
    configuredUrl !== 'http://localhost:3333' &&
    configuredUrl !== 'http://127.0.0.1:3333'
  ) {
    return configuredUrl;
  }

  if (typeof window !== 'undefined' && window.location?.hostname) {
    const protocol = window.location.protocol === 'https:' ? 'https:' : 'http:';
    return `${protocol}//${window.location.hostname}:3333`;
  }

  return configuredUrl || 'http://localhost:3333';
}

export const api = axios.create({
  baseURL: resolveApiBaseUrl(),
  timeout: 20000,
});

api.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    if (window.location?.hostname) {
      config.baseURL = resolveApiBaseUrl();
    }
    if (!config.headers.get('Authorization')) {
      const token = sessionStorage.getItem('pix_token');
      if (token) {
        config.headers.set('Authorization', `Bearer ${token}`);
      }
    }
  }
  return config;
});
