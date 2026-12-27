export type AppStatus = 'DRAFT' | 'PUBLISHED';
export type Permission = 'APP_READ' | 'APP_WRITE';
export interface CapabilityOption { value: string; label: string }
export interface AdminContext {
  userId: string;
  displayName: string;
  departmentId: string;
  departmentName: string;
  permissions: string[];
  capabilityOptions: CapabilityOption[];
  defaultIconUrl: string;
}
export interface AppInput {
  appId: string;
  appName: string;
  entryUrl: string;
  minBridgeVersion: string;
  requiredCapabilities: string[];
}
export interface AdminApp extends AppInput {
  // Current derived icon URL, not accepted by any metadata write.
  iconUrl: string;
  hasIcon: boolean;
  // Unknown future states are read-only, not implicitly published.
  status: string;
  revision: number;
  hasApprovedAudience: boolean;
  updatedAt: string;
}
export interface AppListRequest {
  keyword?: string;
  status?: AppStatus;
  page?: number;
  pageSize?: number;
}
export interface AppList {
  items: AdminApp[];
  total: number;
  page: number;
  pageSize: number;
}
export type CreateApp = AppInput;
export type UpdateApp = AppInput & { expectedRevision: number };
export interface SetStatus { appId: string; status: AppStatus; expectedRevision: number }
export interface UploadIcon { appId: string; expectedRevision: number; file: File }
export interface AdminApi {
  context(signal?: AbortSignal): Promise<AdminContext>;
  list(request: AppListRequest, signal?: AbortSignal): Promise<AppList>;
  detail(appId: string, signal?: AbortSignal): Promise<AdminApp>;
  create(request: CreateApp): Promise<AdminApp>;
  update(request: UpdateApp): Promise<AdminApp>;
  setStatus(request: SetStatus): Promise<AdminApp>;
  uploadIcon(request: UploadIcon): Promise<AdminApp>;
}
export const routes = {
  context: '/api/admin/v1/context',
  list: '/api/admin-app/v1/list',
  detail: '/api/admin-app/v1/detail',
  create: '/api/admin-app/v1/create',
  update: '/api/admin-app/v1/update',
  setStatus: '/api/admin-app/v1/setStatus',
  uploadIcon: '/api/admin-app/v1/uploadIcon',
} as const;
export function canWrite(context: AdminContext): boolean {
  return context.permissions.includes('APP_READ') && context.permissions.includes('APP_WRITE');
}
export function isKnownStatus(status: string): status is AppStatus {
  return status === 'DRAFT' || status === 'PUBLISHED';
}
