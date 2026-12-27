import { useEffect, useState, type FormEvent } from 'react';
import type { AdminApp, AdminContext, AppInput } from '../../shared/api/types';
import { isKnownStatus } from '../../shared/api/types';

const idPattern = /^[a-z][a-z0-9-]{0,63}$/;
const versionPattern = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;
function validUrl(value: string): boolean {
  if (value.length > 2048 || !value.startsWith('https://')) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && Boolean(url.hostname) && !url.username && !url.password;
  } catch { return false; }
}
export function validateInput(values: AppInput, create: boolean): string | undefined {
  if (!idPattern.test(values.appId)) return '應用 ID 須以小寫英文字母開頭，最多 64 字，可包含數字或連字號。';
  if (!values.appName.trim() || values.appName.length > 100) return '應用名稱須為 1–100 字。';
  if (!validUrl(values.entryUrl)) return '請輸入有效的 HTTPS 應用入口。';
  if ((!create || values.iconUrl) && !validUrl(values.iconUrl)) return '請輸入有效的 HTTPS 圖示網址。';
  if (!versionPattern.test(values.minBridgeVersion)) return '最低 Bridge 版本須為三段非負整數，例如 1.0.0。';
  if (values.requiredCapabilities.length > 32 || new Set(values.requiredCapabilities).size !== values.requiredCapabilities.length) return '必要能力不得重複或超過 32 項。';
}
interface Props {
  context: AdminContext;
  app?: AdminApp;
  readOnly: boolean;
  busy: boolean;
  blocked?: boolean;
  onSave(values: AppInput): Promise<void>;
  onDirtyChange?(dirty: boolean): void;
  onCancel(): void;
}
export function AppForm({ context, app, readOnly, busy, blocked = false, onSave, onCancel, onDirtyChange }: Props) {
  const [values, setValues] = useState<AppInput>(() => app ? {
    appId: app.appId, appName: app.appName, iconUrl: app.iconUrl, entryUrl: app.entryUrl,
    minBridgeVersion: app.minBridgeVersion, requiredCapabilities: [...app.requiredCapabilities],
  } : { appId: '', appName: '', iconUrl: context.defaultIconUrl, entryUrl: '',
    minBridgeVersion: '1.0.0', requiredCapabilities: [] });
  const [validation, setValidation] = useState<string>();
  const published = app?.status === 'PUBLISHED';
  const dirty = app !== undefined && (values.appName !== app.appName || values.iconUrl !== app.iconUrl ||
    values.entryUrl !== app.entryUrl || values.minBridgeVersion !== app.minBridgeVersion ||
    JSON.stringify([...values.requiredCapabilities].sort()) !== JSON.stringify([...app.requiredCapabilities].sort()));
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  const disabled = readOnly || busy || blocked || (app !== undefined && !isKnownStatus(app.status));
  const change = <K extends keyof AppInput>(key: K, value: AppInput[K]) => {
    setValues(old => ({ ...old, [key]: value })); setValidation(undefined);
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (disabled) return;
    const problem = validateInput(values, !app);
    if (problem) { setValidation(problem); return; }
    await onSave({ ...values, appName: values.appName.trim() });
  };
  const allCapabilities = [...context.capabilityOptions];
  for (const value of values.requiredCapabilities) {
    if (!allCapabilities.some(option => option.value === value)) allCapabilities.push({ value, label: value });
  }
  return <form className="app-form" onSubmit={submit} noValidate>
    <fieldset disabled={disabled} className="form-fields">
      <legend className="sr-only">應用資料</legend>
      {published && <p className="notice">已上架應用僅可修改名稱與圖示。入口、Bridge 版本及必要能力須先下架才能修改。</p>}
      <div className="field-pair">
        <label><span>應用 ID <span className="required">*</span></span><input value={values.appId} disabled={Boolean(app)}
          onChange={e => change('appId', e.target.value)} maxLength={64} required placeholder="knowledge" autoComplete="off" /></label>
        <label><span>應用名稱 <span className="required">*</span></span><input value={values.appName} onChange={e => change('appName', e.target.value)}
          maxLength={100} required placeholder="知識庫" /></label>
      </div>
      <label><span>應用入口 <span className="required">*</span></span><input type="url" inputMode="url" value={values.entryUrl}
        disabled={published} onChange={e => change('entryUrl', e.target.value)} maxLength={2048} placeholder="https://…" required />
        <small>僅允許後端核准的 HTTPS 來源。</small></label>
      <label><span>圖示網址 {app && <span className="required">*</span>}</span><input type="url" inputMode="url" value={values.iconUrl}
        onChange={e => change('iconUrl', e.target.value)} maxLength={2048} placeholder="https://…" />
        {!app && <small>留空時使用後端預設圖示。</small>}</label>
      <label><span>最低 Bridge 版本 <span className="required">*</span></span><input value={values.minBridgeVersion}
        disabled={published} onChange={e => change('minBridgeVersion', e.target.value)} required placeholder="1.0.0" /></label>
      <fieldset disabled={published} className="capability-field"><legend>必要能力</legend>
        <div className="capabilities">{allCapabilities.length ? allCapabilities.map(option => <label className="checkbox" key={option.value}>
          <input type="checkbox" checked={values.requiredCapabilities.includes(option.value)}
            onChange={e => change('requiredCapabilities', e.target.checked
              ? [...values.requiredCapabilities, option.value].sort()
              : values.requiredCapabilities.filter(value => value !== option.value))} />
          {option.label}
        </label>) : <span className="muted">目前沒有可選能力</span>}</div>
        <small>純手機應用可不選取。</small>
      </fieldset>
    </fieldset>
    {validation && <p role="alert" className="message warning">{validation}</p>}
    <div className="form-actions"><button type="button" className="button secondary" disabled={busy} onClick={onCancel}>{readOnly ? '返回' : '取消'}</button>
      {!readOnly && <button type="submit" className="button primary" disabled={disabled}>{busy ? '儲存中…' : app ? '儲存變更' : '建立草稿'}</button>}
    </div>
  </form>;
}
