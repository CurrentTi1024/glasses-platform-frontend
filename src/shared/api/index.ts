import { createAdminApi, createHttp, timeoutMs } from './client';
import type { AdminApi } from './types';
export async function initializeApi(): Promise<{ api: AdminApi; mock: boolean }> {
  const http = createHttp(import.meta.env.VITE_API_BASE_PATH, timeoutMs(import.meta.env.VITE_API_TIMEOUT_MS));
  if (import.meta.env.DEV && import.meta.env.VITE_DEV_MOCK === 'true') {
    const { createMockAdapter } = await import('../../dev/mock');
    http.defaults.adapter = createMockAdapter();
    return { api: createAdminApi(http), mock: true };
  }
  return { api: createAdminApi(http), mock: false };
}
