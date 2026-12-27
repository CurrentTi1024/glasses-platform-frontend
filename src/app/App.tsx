import { useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { SSO_REQUIRED_EVENT, isCancelled, toApiError, ApiError } from '../shared/api/client';
import type { AdminApi, AdminContext } from '../shared/api/types';
import { canWrite } from '../shared/api/types';
import { AppListPage } from '../features/applications/AppListPage';
import { AppDetailPage } from '../features/applications/AppDetailPage';

function DetailRoute({ api, context }: { api: AdminApi; context: AdminContext }) {
  const { appId } = useParams();
  return <AppDetailPage key={appId} api={api} context={context}/>;
}
export function App({ api, mock = false }: { api: AdminApi; mock?: boolean }) {
  const [context, setContext] = useState<AdminContext>();
  const [error, setError] = useState<ApiError>();
  const [reload,setReload] = useState(0);
  const [expired, setExpired] = useState(false);
  const location = useLocation();
  useEffect(() => {
    const onExpiry=()=>{ setExpired(true); setContext(undefined); };
    window.addEventListener(SSO_REQUIRED_EVENT,onExpiry);
    return()=>window.removeEventListener(SSO_REQUIRED_EVENT,onExpiry);
  },[]);
  useEffect(() => {
    const controller = new AbortController(); let live = true;
    setContext(undefined); setError(undefined); setExpired(false);
    api.context(controller.signal).then(result => {
      if (!live) return;
      if (!result.permissions.includes('APP_READ')) {
        setError(new ApiError('沒有讀取權限。', 403, null, 'error')); return;
      }
      setContext(result);
    }).catch(problem => {
      if (live && !isCancelled(problem)) setError(toApiError(problem));
    });
    return () => { live = false; controller.abort(); };
  }, [api,reload]);
  const denied = error?.status===403;
  const signedOut = expired || error?.status===401;
  return <div className="shell">
    <a className="skip-link" href="#main">跳至主要內容</a>
    <aside className="sidebar"><Link to="/applications" className="brand" aria-label="Glasses Platform 應用管理">
      <span className="brand-mark" aria-hidden="true">G</span><span>Glasses Platform<small>管理平台</small></span>
    </Link><nav aria-label="主選單"><Link to="/applications" aria-current={location.pathname.startsWith('/applications')?'page':undefined} className="nav-item"><span aria-hidden="true">▦</span> 應用程式</Link></nav>
      <div className="sidebar-bottom"><span className="avatar" aria-hidden="true">{context?.displayName.slice(0,1)||'?'}</span>
        <div><strong>{context?.displayName || '未登入'}</strong><small>{context?canWrite(context)?'管理員':'唯讀':'公司 SSO'}</small>{context?.departmentName && <small>{context.departmentName}</small>}</div></div>
    </aside>
    <div className="workspace">
      <header className="topbar"><span>管理中心</span>{mock && <span className="mock-label" role="status">開發模式 · 模擬資料</span>}</header>
      <main id="main" className="main-content">
        {!context ? signedOut || denied || error ? <section className="card empty-state">
          <h1>{signedOut?'登入已失效':denied?'無法存取':'無法連線'}</h1>
          <p role="alert">{signedOut?'請透過公司 SSO 重新登入後返回。':denied?'目前帳號沒有存取管理平台的權限。':error?.message}</p>
          <button type="button" className="button primary" onClick={()=>setReload(old=>old+1)}>重新確認登入狀態</button>
        </section> : <div className="card empty-state" role="status"><span className="spinner" aria-hidden="true"/>正在確認管理權限…</div> :
          <Routes>
            <Route path="/" element={<Navigate to="/applications" replace/>}/>
            <Route path="/applications" element={<AppListPage api={api} context={context}/>}/>
            <Route path="/applications/new" element={<AppDetailPage key="create" api={api} context={context} create/>}/>
            <Route path="/applications/:appId/detail" element={<DetailRoute api={api} context={context}/>}/>
            <Route path="*" element={<section className="card empty-state"><h1>找不到頁面</h1><Link className="button secondary" to="/applications">返回應用清單</Link></section>}/>
          </Routes>}
      </main>
    </div>
  </div>;
}
