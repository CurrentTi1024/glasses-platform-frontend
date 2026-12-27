import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useLocation } from 'react-router-dom';
import type { AdminApi, AdminApp, AdminContext, AppInput, AppStatus } from '../../shared/api/types';
import { canWrite, isKnownStatus } from '../../shared/api/types';
import { isCancelled, toApiError, type ApiError } from '../../shared/api/client';
import { AppForm } from './AppForm';
import { IconPicker } from './AppIcon';
import { ErrorNotice, StatusBadge } from './AppListPage';

export function AppDetailPage({ api, context, create = false }: { api: AdminApi; context: AdminContext; create?: boolean }) {
  const navigate = useNavigate();
  const { appId } = useParams();
  const location = useLocation();
  const writable = canWrite(context);
  const [app, setApp] = useState<AdminApp>();
  const [loading, setLoading] = useState(!create);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [formEpoch, setFormEpoch] = useState(0);
  const [iconFile, setIconFile] = useState<File | null>(null);
  const [iconNotice, setIconNotice] = useState<string | undefined>(()=>{
    const state: unknown = location.state;
    return state && typeof state==='object' && 'iconNotice' in state && typeof state.iconNotice==='string' ? state.iconNotice : undefined;
  });
  const [error, setError] = useState<ApiError>();
  const [latest, setLatest] = useState<AdminApp>();
  const [blocked, setBlocked] = useState(false);
  const [confirmStatus, setConfirmStatus] = useState<AppStatus>();
  const [saved, setSaved] = useState<string>();
  const [reload, setReload] = useState(0);
  // Synchronous guard prevents duplicate mutation submissions before React rerenders.
  const writeLock = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    if (create || !appId) return;
    const controller = new AbortController(); let live = true;
    setLoading(true); setError(undefined); setLatest(undefined); setIconFile(null); setBlocked(false); setConfirmStatus(undefined); setSaved(undefined);
    api.detail(appId, controller.signal).then(result => {
      if (live) { setApp(result); setLoading(false); }
    }).catch(problem => {
      if (live && !isCancelled(problem)) { setError(toApiError(problem)); setApp(undefined); setLoading(false); }
    });
    return () => { live = false; controller.abort(); };
  }, [api, create, appId, reload]);

  async function reconcile(target: string, problem: ApiError) {
    if (problem.status !== 409 && !problem.uncertain) return;
    setBlocked(true);
    try {
      const current = await api.detail(target);
      if (alive.current) setLatest(current);
    } catch {
      // Preserve the original mutation error; an unknown or not-found outcome
      // needs explicit reload/reconciliation, never an automatic resubmission.
    }
  }

  async function mutate(target: string, operation: () => Promise<AdminApp>, onSuccess: (result: AdminApp) => void) {
    if (!writable || blocked || writeLock.current) return;
    writeLock.current = true; setBusy(true); setError(undefined); setSaved(undefined);
    try {
      const result = await operation();
      if (alive.current) onSuccess(result);
    } catch (problem) {
      if (!alive.current) return;
      const normalized = toApiError(problem); setError(normalized);
      await reconcile(target, normalized);
    } finally {
      writeLock.current = false;
      if (alive.current) setBusy(false);
    }
  }

  async function save(values: AppInput, file: File | null) {
    if (create) {
      const request = { appId: values.appId, appName: values.appName, entryUrl: values.entryUrl,
        minBridgeVersion: values.minBridgeVersion, requiredCapabilities: values.requiredCapabilities };
      // One user action, deliberately two sequential operations. After create succeeds,
      // never retry creation or delete the draft if the independent upload fails.
      let partialNotice: string | undefined;
      await mutate(values.appId, async ()=>{
        const draft=await api.create(request);
        if (!alive.current) return draft;
        if (file) {
          try { return await api.uploadIcon({appId:draft.appId,expectedRevision:draft.revision,file}); }
          catch(problem) {
            const failure=toApiError(problem);
            partialNotice=`草稿已建立，圖示上傳未確認：${failure.message}。請先核對目前圖示，再選擇檔案重新上傳。`;
            return draft;
          }
        }
        return draft;
      }, result => {
        navigate(`/applications/${encodeURIComponent(result.appId)}/detail`, {replace:true,state:partialNotice?{iconNotice:partialNotice}:undefined});
      });
    } else if (app && isKnownStatus(app.status)) {
      const request = { ...values, expectedRevision: app.revision };
      await mutate(app.appId, () => api.update(request), result => {
        setApp(result); setFormEpoch(old=>old+1); setSaved('已儲存變更。'); setConfirmStatus(undefined);
      });
    }
  }
  async function setStatus(status: AppStatus) {
    if (!app || dirty || iconFile || !isKnownStatus(app.status) || (status === 'PUBLISHED' && (!app.hasApprovedAudience || !app.hasIcon))) return;
    await mutate(app.appId, () => api.setStatus({ appId: app.appId, status, expectedRevision: app.revision }),
      result => { setApp(result); setFormEpoch(old=>old+1); setSaved(status === 'PUBLISHED' ? '已上架應用。' : '已下架應用。'); setConfirmStatus(undefined); });
  }

  async function uploadSelectedIcon() {
    if (!app || dirty || !iconFile || !isKnownStatus(app.status)) return;
    const file=iconFile;
    await mutate(app.appId, ()=>api.uploadIcon({appId:app.appId,expectedRevision:app.revision,file}), result=>{
      setApp(result); setIconFile(null); setIconNotice(undefined); setFormEpoch(old=>old+1);
      setConfirmStatus(undefined); setSaved('已更新圖示。');
      if (location.state) navigate(location.pathname, {replace:true,state:null});
    });
  }

  if (create && !writable) return <div className="card empty-state"><h1>沒有新增權限</h1><Link className="button secondary" to="/applications">返回清單</Link></div>;
  if (loading) return <div className="card empty-state" role="status">正在載入應用資料…</div>;
  if (!create && !app) return <div className="card empty-state">{error && <ErrorNotice error={error}/>}
    <div className="action-row"><Link className="button secondary" to="/applications">返回清單</Link>
      <button className="button secondary" onClick={()=>setReload(old=>old+1)}>重新載入</button></div></div>;
  const known = create || (app !== undefined && isKnownStatus(app.status));
  return <>
    <nav className="breadcrumbs" aria-label="頁面路徑"><Link to="/applications">應用程式</Link><span aria-hidden="true"> / </span>{create?'新增應用':'應用設定'}</nav>
    <div className="page-heading"><div><p className="eyebrow">{create ? 'NEW APPLICATION' : 'APPLICATION SETTINGS'}</p>
      <h1>{create ? '新增應用' : app?.appName}</h1>
      <p className="subtitle">{create ? '先建立未上架的草稿，完成核准後再上架。' : app?.appId}</p></div>
      {app && <StatusBadge status={app.status}/>}
    </div>
    {!known && <p className="message warning" role="alert">應用狀態未知，請更新平台後再操作；目前僅供檢視。</p>}
    <div className="detail-layout">
      <section className="card detail-card" aria-labelledby="config-title">
        <div className="section-title"><h2 id="config-title">基本設定</h2><span className="muted">{app && `修訂 ${app.revision}`}</span></div>
        {error && <ErrorNotice error={error}/>}
        {saved && <p role="status" className="message success">{saved}</p>}
        {iconNotice && <p className="message warning" role="alert">{iconNotice}</p>}
        {blocked && <div className="notice" role="alert">
          {latest ? <>伺服器目前修訂：{latest.revision}。已保留畫面中的輸入，請先載入最新資料再決定是否重新編輯。</> :
            <>無法確認先前操作結果。請重新整理資料或返回清單核對，不會自動重送。</>}
          <div className="action-row">
            {latest && <button className="button secondary" type="button" disabled={busy} onClick={()=>{
              if (create) navigate(`/applications/${encodeURIComponent(latest.appId)}/detail`,{replace:true});
              else { setApp(latest); setLatest(undefined); setBlocked(false); setError(undefined); setConfirmStatus(undefined); setReload(old=>old+1); }
            }}>載入最新資料</button>}
            {!latest && <button className="button secondary" type="button" disabled={busy}
              onClick={()=>create?navigate('/applications'):setReload(old=>old+1)}>{create?'返回清單核對':'重新讀取資料'}</button>}
          </div>
        </div>}
        <AppForm key={create ? 'new' : `${app?.appId}:${app?.revision}:${reload}:${formEpoch}`} context={context} app={app}
          readOnly={!writable || !known} busy={busy} blocked={blocked} onDirtyChange={setDirty} onSave={save} onCancel={()=>navigate('/applications')}/>
        {app && <section className="icon-management" aria-label="應用圖示">
          <h2>應用圖示</h2>
          <IconPicker key={`${app.appId}:${app.revision}:${formEpoch}`} file={iconFile} onChange={setIconFile}
            iconUrl={app.iconUrl} hasIcon={app.hasIcon} disabled={!writable||!known||busy||blocked||dirty}/>
          {writable && known && <div className="form-actions">
            <button className="button primary" type="button" disabled={!iconFile||busy||blocked||dirty}
              onClick={()=>void uploadSelectedIcon()}>{busy?'處理中…':'上傳圖示'}</button>
          </div>}
          {dirty && <small role="status">請先儲存基本設定，再上傳圖示。</small>}
        </section>}
      </section>
      {app && <aside className="card deployment-card" aria-label="上架管理">
        <h2>上架管理</h2><StatusBadge status={app.status}/>
        <p className="muted">上架不代表所有使用者均具有使用權限。</p>
        <div className="policy"><span className={app.hasApprovedAudience?'policy-dot approved':'policy-dot'} aria-hidden="true"/>
        <div><strong>{app.hasApprovedAudience?'已有核准使用範圍':'尚未設定核准使用範圍'}</strong>
        <small>{app.hasApprovedAudience?'使用資格由後端判斷。':'請聯繫管理員設定後再上架。'}</small></div></div>
        {writable && isKnownStatus(app.status) && <>
          {dirty && <small role="status">請先儲存或取消尚未儲存的變更。</small>}
          {iconFile && <small role="status">請先上傳或移除選取的圖示。</small>}
          {!app.hasIcon && <small>尚未上傳圖示，不能上架。</small>}
          {confirmStatus ? <div className="confirm-panel"><p>{confirmStatus==='PUBLISHED'?'確認上架此應用？':'確認下架此應用？之後將無法從 Native 啟動。'}</p>
            <div className="action-row">
              <button className="button secondary" type="button" disabled={busy} onClick={()=>setConfirmStatus(undefined)}>取消</button>
              <button className={`button ${confirmStatus==='PUBLISHED'?'primary':'danger'}`} disabled={busy||blocked||dirty||Boolean(iconFile)||(confirmStatus==='PUBLISHED'&&(!app.hasIcon||!app.hasApprovedAudience))} onClick={()=>void setStatus(confirmStatus)}>確認{confirmStatus==='PUBLISHED'?'上架':'下架'}</button>
            </div></div> : <button type="button" className={`button full ${app.status==='PUBLISHED'?'secondary':'primary'}`}
              disabled={busy||blocked||dirty||Boolean(iconFile)||(app.status==='DRAFT'&&(!app.hasApprovedAudience||!app.hasIcon))}
              onClick={()=>setConfirmStatus(app.status==='PUBLISHED'?'DRAFT':'PUBLISHED')}>{app.status==='PUBLISHED'?'下架應用':'上架應用'}</button>}
        </>}
      </aside>}
    </div>
  </>;
}
