import { useEffect, useState } from 'react';

const MIME_TYPES = new Set(['image/png','image/jpeg','image/webp']);
export const ICON_MAX_BYTES = 2 * 1024 * 1024;

export function validateIcon(file: File): string | undefined {
  if (!MIME_TYPES.has(file.type)) return '只接受 PNG、JPEG 或 WebP 圖檔。';
  if (file.size === 0 || file.size > ICON_MAX_BYTES) return '圖檔大小必須介於 1 byte 與 2 MiB 之間。';
}

// iconUrl is an opaque backend-derived read URL; never submit it to write APIs.
// Only same-origin paths or the explicitly configured object-store origin may be loaded.
// Production requires TLS; a development-only loopback HTTP origin is permitted.
export function safeIconUrl(value?: string, configured = import.meta.env.VITE_ICON_ORIGIN): string | undefined {
  if (!value) return;
  try {
    const url = new URL(value, window.location.origin);
    if (url.username || url.password || url.hash) return;
    const tls = url.protocol === 'https:';
    if (url.origin === window.location.origin && (tls || import.meta.env.DEV)) return url.href;
    if (!configured) return;
    const origin = new URL(configured);
    if (origin.pathname !== '/' || origin.search || origin.hash || origin.username || origin.password) return;
    const devLoopback = import.meta.env.DEV && origin.protocol === 'http:' &&
      ['127.0.0.1','localhost','[::1]'].includes(origin.hostname);
    if (origin.origin !== url.origin || !(tls || devLoopback)) return;
    return url.href;
  } catch { return; }
}

export function AppIcon({ iconUrl, hasIcon = false, localFile }: { iconUrl?: string; hasIcon?: boolean; localFile?: File | null }) {
  const [preview, setPreview] = useState<string>();
  const [failedSrc, setFailedSrc] = useState<string>();
  useEffect(()=>{
    if (!localFile || typeof URL.createObjectURL !== 'function') {setPreview(undefined);return;}
    try {
      const src=URL.createObjectURL(localFile);
      setPreview(src);
      return ()=>URL.revokeObjectURL(src);
    } catch { setPreview(undefined); }
  },[localFile]);
  const src=localFile ? preview : (hasIcon ? safeIconUrl(iconUrl) : undefined);
  return <span className="app-icon" aria-hidden="true">{src && failedSrc!==src ?
    <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={()=>setFailedSrc(src)} /> : '▦'}</span>;
}

interface PickerProps {
  file: File | null;
  onChange(file: File | null): void;
  disabled: boolean;
  iconUrl?: string;
  hasIcon?: boolean;
}
export function IconPicker({file,onChange,disabled,iconUrl,hasIcon}:PickerProps) {
  const [error,setError]=useState<string>();
  return <div className="icon-picker">
    <div className="icon-preview">
      <AppIcon iconUrl={iconUrl} hasIcon={hasIcon} localFile={file}/>
      <div><strong>{file ? '待上傳圖示' : hasIcon ? '目前已有圖示' : '尚未上傳圖示'}</strong>
      <small>{file ? file.name : 'PNG、JPEG、WebP · 最大 2 MiB'}</small></div>
    </div>
    <label className="icon-file-label"><span>選擇圖示檔案</span><input type="file" accept="image/png,image/jpeg,image/webp"
      aria-label="選擇圖示檔案" disabled={disabled} onChange={event=>{
        const input=event.currentTarget;
        const selected=input.files?.[0];
        input.value='';
        if(!selected)return;
        const problem=validateIcon(selected);
        setError(problem);
        onChange(problem ? null : selected);
      }}/></label>
    {file && <button className="button text" type="button" disabled={disabled} onClick={()=>{setError(undefined);onChange(null);}}>移除選取檔案</button>}
    {error && <p className="message warning" role="alert">{error}</p>}
    <small>檔案格式及實際影像安全性由後端再次驗證。</small>
  </div>;
}
