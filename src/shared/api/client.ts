import axios, { AxiosError, type AxiosInstance } from 'axios';
import { routes, type AdminApi, type AdminApp, type AdminContext, type AppList } from './types';

export const SSO_REQUIRED_EVENT = 'glasses:sso-required';
export class ApiError extends Error {
  constructor(message: string, public readonly status: number, public readonly code: number | null,
    public readonly severity: 'error' | 'warning', public readonly uncertain = false) {
    super(message);
    this.name = 'ApiError';
  }
}
const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const isString = (value: unknown): value is string => typeof value === 'string';
const isStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every(isString);
const isInteger = (value: unknown, min = 0): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min;

function transport(status: number, body: unknown, uncertain = false): ApiError {
  const validError = isRecord(body) && isInteger(body.code, 1) && isString(body.message) && body.data === null;
  const fallback = status === 401 ? '登入已失效，請透過公司 SSO 重新登入。' :
    status === 403 ? '沒有操作權限。' :
    status === 409 ? '資料已變更，請重新載入。' :
    status ? `請求失敗（HTTP ${status}）。` : '無法連線或請求逾時，請確認網路。';
  if (status === 401 && typeof window !== 'undefined') window.dispatchEvent(new Event(SSO_REQUIRED_EVENT));
  return new ApiError(validError ? body.message as string : fallback, status,
    validError ? body.code as number : null, 'error', uncertain || status >= 500);
}
function invalidResponse(): never {
  throw new ApiError('回應格式不符，無法確認資料，請重新載入。', 200, null, 'error', true);
}

export function safeBasePath(value: string | undefined): string {
  const path = (value || '').trim();
  if (!path || path === '/') return '';
  // Optional path prefix; never a new origin, query string, hash, or traversal.
  if (!/^\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\/?$/.test(path)) {
    throw new Error('VITE_API_BASE_PATH must be a same-origin path prefix');
  }
  return path.replace(/\/$/, '');
}
export function timeoutMs(value: string | undefined): number {
  if (value === undefined || value === '') return 10_000;
  const ms = Number(value);
  if (!Number.isSafeInteger(ms) || ms < 1000 || ms > 120_000) {
    throw new Error('VITE_API_TIMEOUT_MS must be 1000–120000');
  }
  return ms;
}

export function createHttp(baseURL = '', timeout = 10_000): AxiosInstance {
  const http = axios.create({
    baseURL: safeBasePath(baseURL), timeout, headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    // Same-origin browser credentials follow normal browser rules; no credential generation.
  });
  http.interceptors.response.use((response) => {
    if (response.status !== 200) throw transport(response.status, response.data);
    const body: unknown = response.data;
    if (!isRecord(body) || !isInteger(body.code) || !isString(body.message) || !('data' in body)) invalidResponse();
    if (body.code !== 0) {
      if (body.data !== null || !body.message) invalidResponse();
      throw new ApiError(body.message, 200, body.code, 'warning');
    }
    if (body.message !== 'success' || body.data === null) invalidResponse();
    return { ...response, data: body.data };
  }, (error: unknown) => {
    if (axios.isCancel(error)) return Promise.reject(error);
    if (axios.isAxiosError(error)) return Promise.reject(transport(error.response?.status ?? 0, error.response?.data, !error.response));
    return Promise.reject(transport(0, null, true));
  });
  return http;
}

export function validateApp(value: unknown): AdminApp {
  if (!isRecord(value) || !isString(value.appId) || !isString(value.appName) ||
    !isString(value.iconUrl) || typeof value.hasIcon !== 'boolean' || !isString(value.entryUrl) || !isString(value.minBridgeVersion) ||
    !isStrings(value.requiredCapabilities) || !isString(value.status) ||
    !isInteger(value.revision, 1) || typeof value.hasApprovedAudience !== 'boolean' ||
    !isString(value.updatedAt)) invalidResponse();
  // Copy only fields used by the UI; never spread server-owned unknown fields into requests.
  return {
    appId: value.appId, appName: value.appName, iconUrl: value.iconUrl, hasIcon: value.hasIcon,
    entryUrl: value.entryUrl, minBridgeVersion: value.minBridgeVersion,
    requiredCapabilities: [...value.requiredCapabilities], status: value.status,
    revision: value.revision, hasApprovedAudience: value.hasApprovedAudience, updatedAt: value.updatedAt,
  };
}
function validateContext(value: unknown): AdminContext {
  if (!isRecord(value) || !isString(value.userId) || !isString(value.displayName) ||
    !isString(value.departmentId) || !isString(value.departmentName) ||
    !isStrings(value.permissions) || !Array.isArray(value.capabilityOptions) || !isString(value.defaultIconUrl)) invalidResponse();
  const capabilityOptions = value.capabilityOptions.map((option: unknown) => {
    if (!isRecord(option) || !isString(option.value) || !isString(option.label)) invalidResponse();
    return { value: option.value, label: option.label };
  });
  if (new Set(capabilityOptions.map(option => option.value)).size !== capabilityOptions.length) invalidResponse();
  return { userId: value.userId, displayName: value.displayName, departmentId: value.departmentId, departmentName: value.departmentName, permissions: [...value.permissions],
    capabilityOptions, defaultIconUrl: value.defaultIconUrl };
}
function validateList(value: unknown): AppList {
  if (!isRecord(value) || !Array.isArray(value.items) || !isInteger(value.total) ||
    !isInteger(value.page, 1) || !isInteger(value.pageSize, 1) || value.pageSize > 100 ||
    value.items.length > value.pageSize || value.total < value.items.length) invalidResponse();
  return { items: value.items.map(validateApp), total: value.total, page: value.page, pageSize: value.pageSize };
}

export function createAdminApi(http: AxiosInstance): AdminApi {
  async function call<T>(path: string, body: object, validate: (value: unknown) => T,
    read = false, signal?: AbortSignal): Promise<T> {
    try {
      const response = await http.post<unknown>(path, body, { signal, ...(body instanceof FormData ? {headers:{'Content-Type':undefined}} : {}) });
      return validate(response.data);
    } catch (error) {
      // Read requests may retry a connection error once, never an HTTP error or write.
      if (read && !signal?.aborted && error instanceof ApiError && error.status === 0) {
        const response = await http.post<unknown>(path, body, { signal, ...(body instanceof FormData ? {headers:{'Content-Type':undefined}} : {}) });
        return validate(response.data);
      }
      throw error;
    }
  }
  return {
    context: (signal) => call(routes.context, {}, validateContext, true, signal),
    list: (request, signal) => call(routes.list, request, validateList, true, signal),
    detail: (appId, signal) => call(routes.detail, { appId }, validateApp, true, signal),
    create: (request) => call(routes.create, request, validateApp),
    update: (request) => call(routes.update, request, validateApp),
    setStatus: (request) => call(routes.setStatus, request, validateApp),
    uploadIcon: ({appId, expectedRevision, file}) => {
      const form = new FormData();
      form.append('appId', appId);
      form.append('expectedRevision', String(expectedRevision));
      form.append('file', file, file.name);
      // Let browser/Axios construct the multipart boundary; never force JSON.
      return call(routes.uploadIcon, form, validateApp);
    },
  };
}
export function isCancelled(error: unknown): boolean {
  return axios.isCancel(error) || (error instanceof AxiosError && error.code === 'ERR_CANCELED');
}
export function toApiError(error: unknown): ApiError {
  return error instanceof ApiError ? error : new ApiError('無法完成操作，請重新整理。', 0, null, 'error', true);
}
