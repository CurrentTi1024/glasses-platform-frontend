import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import type { AdminApi, AdminContext, AppList, AppStatus } from '../../shared/api/types';
import { AppIcon } from './AppIcon';
import { canWrite, isKnownStatus } from '../../shared/api/types';
import { isCancelled, toApiError, type ApiError } from '../../shared/api/client';

export function StatusBadge({ status }: { status: string }) {
  return <span className={`status-badge ${status === 'PUBLISHED' ? 'published' : 'draft'}`}>
    <span aria-hidden="true" className="status-dot"/>{status === 'PUBLISHED' ? '已上架' : status === 'DRAFT' ? '未上架' : '未知狀態'}
  </span>;
}
export function ErrorNotice({ error }: { error: ApiError }) {
  return <p role="alert" className={`message ${error.severity}`}>{error.message}</p>;
}
interface Query { keyword: string; status: '' | AppStatus; page: number; pageSize: number }
export function AppListPage({ api, context }: { api: AdminApi; context: AdminContext }) {
  const [pendingKeyword, setPendingKeyword] = useState('');
  const [query, setQuery] = useState<Query>({ keyword: '', status: '', page: 1, pageSize: 20 });
  const [reload, setReload] = useState(0);
  const [list, setList] = useState<AppList>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<ApiError>();
  useEffect(() => {
    const controller = new AbortController();
    let live = true;
    setBusy(true); setError(undefined);
    api.list({ keyword: query.keyword, ...(query.status ? {status: query.status} : {}),
      page: query.page, pageSize: query.pageSize }, controller.signal).then(result => {
      if (!live) return;
      setList(result); setBusy(false);
    }).catch(problem => {
      if (!live || isCancelled(problem)) return;
      setError(toApiError(problem)); setList(undefined); setBusy(false);
    });
    return () => { live = false; controller.abort(); };
  }, [api, query, reload]);
  const search = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setQuery(old => ({ ...old, keyword: pendingKeyword.trim(), page: 1 }));
  };
  const total = list?.total ?? 0;
  const shownPage = list?.page ?? query.page;
  const pages = Math.max(1, Math.ceil(total / (list?.pageSize ?? query.pageSize)));
  const writable = canWrite(context);
  return <>
    <div className="page-heading"><div><p className="eyebrow">APPLICATIONS</p><h1>應用程式</h1>
      <p className="subtitle">管理眼鏡工作平台上的應用與上架狀態。</p></div>
      {writable && <Link className="button primary" to="/applications/new"><span aria-hidden="true">＋</span> 新增應用</Link>}
    </div>
    <section className="card" aria-label="應用清單" aria-busy={busy}>
      <div className="toolbar">
        <form className="search" onSubmit={search}>
          <label className="sr-only" htmlFor="app-search">搜尋應用</label>
          <input id="app-search" type="search" value={pendingKeyword} maxLength={100}
            onChange={event => setPendingKeyword(event.target.value)} placeholder="搜尋應用名稱或 ID" />
          <button className="button secondary" type="submit">搜尋</button>
          {(query.keyword || pendingKeyword) && <button className="button text" type="button" onClick={() => {
            setPendingKeyword(''); setQuery(old => ({...old, keyword: '', page: 1 }));
          }}>清除</button>}
        </form>
        <label className="filter-label">上架狀態
          <select aria-label="篩選上架狀態" value={query.status}
            onChange={e => setQuery(old => ({...old, status: e.target.value as Query['status'], page: 1}))}>
            <option value="">全部</option><option value="DRAFT">未上架</option><option value="PUBLISHED">已上架</option>
          </select></label>
        <button className="button text" type="button" onClick={() => setReload(old => old+1)} disabled={busy}>重新整理</button>
      </div>
      {busy ? <div className="empty-state" role="status"><span className="spinner" aria-hidden="true"/>正在載入應用…</div> :
       error ? <div className="empty-state"><ErrorNotice error={error}/><button type="button" className="button secondary" onClick={() => setReload(old=>old+1)}>再試一次</button></div> :
       !list?.items.length ? <div className="empty-state"><span className="empty-icon" aria-hidden="true">▦</span><strong>沒有符合條件的應用</strong>
         <p>試試清除搜尋或篩選條件。</p>{shownPage>1 && <button className="button secondary" onClick={() => setQuery(old=>({...old,page:1}))}>返回第一頁</button>}</div> :
       <div className="table-wrap"><table><thead><tr><th scope="col">應用名稱 / ID</th><th scope="col">上架狀態</th>
        <th scope="col">最低 Bridge 版本</th><th scope="col">必要能力</th><th scope="col">更新時間</th><th scope="col" className="action-cell">操作</th></tr></thead>
        <tbody>{list.items.map(app => <tr key={app.appId}>
          <td><div className="app-cell"><AppIcon iconUrl={app.iconUrl} hasIcon={app.hasIcon}/><div><Link className="app-name" to={`/applications/${encodeURIComponent(app.appId)}/detail`}>{app.appName}</Link><small>{app.appId}</small></div></div></td>
          <td><StatusBadge status={app.status}/>{!app.hasApprovedAudience && <small className="small-warning">未配置核准範圍</small>}</td>
          <td>{app.minBridgeVersion}</td><td className="cap-cell">{app.requiredCapabilities.length ? app.requiredCapabilities.map(c => context.capabilityOptions.find(o=>o.value===c)?.label ?? c).join('、') : '—'}</td>
          <td><time dateTime={app.updatedAt}>{formatDate(app.updatedAt)}</time></td>
          <td className="action-cell"><Link className="button text" aria-label={`${writable && isKnownStatus(app.status) ? '編輯' : '檢視'} ${app.appName}`}
             to={`/applications/${encodeURIComponent(app.appId)}/detail`}>{writable && isKnownStatus(app.status) ? '編輯' : '檢視'}</Link></td>
        </tr>)}</tbody></table></div>}
      {!busy && !error && list && <div className="pagination"><span>共 {total} 筆</span>
        <label>每頁 <select aria-label="每頁筆數" value={query.pageSize} onChange={e=>setQuery(old=>({...old,pageSize:Number(e.target.value),page:1}))}>
          {[20,50,100].map(size=><option key={size} value={size}>{size}</option>)}</select> 筆</label>
        <div className="page-buttons"><button className="button secondary" disabled={shownPage<=1}
          onClick={()=>setQuery(old=>({...old,page:Math.max(1,shownPage-1)}))}>上一頁</button>
          <span aria-live="polite">{shownPage} / {pages}</span><button className="button secondary" disabled={shownPage>=pages}
          onClick={()=>setQuery(old=>({...old,page:shownPage+1}))}>下一頁</button></div>
      </div>}
    </section>
  </>;
}
function formatDate(date: string): string {
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime()) ? '—' : new Intl.DateTimeFormat('zh-TW', { dateStyle: 'short', timeStyle: 'short' }).format(parsed);
}
