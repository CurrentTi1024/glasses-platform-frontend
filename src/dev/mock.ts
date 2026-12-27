/** Isolated browser development fixtures. Never imported by production entry. */
import { CanceledError, type AxiosAdapter, type AxiosResponse } from 'axios';
import { validateIcon } from '../features/applications/AppIcon';
import { routes, type AdminApp, type AdminContext, type AppInput, type AppStatus } from '../shared/api/types';

const defaultIconUrl = 'https://apps.example.com/icons/default.svg';
const context: AdminContext = {
  userId: 'test-admin', displayName: '測試管理員', departmentId:'test-dept', departmentName:'測試部門', permissions: ['APP_READ','APP_WRITE'],
  capabilityOptions: [{value:'display',label:'文字顯示'},{value:'microphone',label:'麥克風'}], defaultIconUrl,
};
const clone = <T>(value:T):T => JSON.parse(JSON.stringify(value)) as T;
// Synthetic mock grant for the one documented development application. Real PG
// requires an explicit DBA grant after the draft row exists.
const condition = (id:string) => id === 'knowledge';
const sorted = (values:string[])=>[...values].sort();
function sensitive(part:string) {
  return [...new URLSearchParams(part).keys()].some(raw => {
    const key=raw.replace(/[^\p{L}\p{N}]/gu,'').toLowerCase();
    return ['token','secret','password','credential','apikey','ticket'].some(term=>key.includes(term)) ||
      ['code','authcode','authorization','auth','session','signature','jwt'].includes(key);
  });
}
function approved(url:string) {
  if(url.length>2048||!url.startsWith('https://')||/[\s\\]/u.test(url)||Array.from(url).some(char=>char.charCodeAt(0)<32||char.charCodeAt(0)===127))return false;
  try { const parsed=new URL(url),fragment=parsed.hash.slice(1),routeQuery=fragment.indexOf('?');
    return parsed.origin==='https://apps.example.com'&&!parsed.username&&!parsed.password&&parsed.href.length<=2048&&
      !sensitive(parsed.search)&&!sensitive(fragment)&&!(routeQuery>=0&&sensitive(fragment.slice(routeQuery+1)));
  } catch { return false; }
}

export function createMockAdapter(options: {readOnly?: boolean; seed?: AdminApp[]; signedOut?: boolean; uploadUnavailable?: boolean} = {}): AxiosAdapter {
  const registry = new Map((options.seed ?? []).map(app => [app.appId,clone(app)]));
  return async config => {
    if (config.signal?.aborted) throw new CanceledError();
    const result = (status:number, code:number, message:string, data:unknown = null): AxiosResponse => ({
      config, status, statusText: String(status), headers: {'content-type':'application/json'}, data:{code,message,data},
    });
    const ok = (value:unknown) => result(200,0,'success',clone(value));
    const bad = () => result(400,31000,'Invalid request parameters.');
    if (options.signedOut) return result(401,31001,'Sign-in required.');
    if (config.url===routes.uploadIcon) {
      if (String(config.method).toLowerCase()!=='post') return bad();
      if(options.readOnly) return result(403,31002,'Permission denied.');
      const form:unknown=config.data;
      if(!(form instanceof FormData) || [...form.keys()].some(k=>!['appId','expectedRevision','file'].includes(k)) ||
        ['appId','expectedRevision','file'].some(k=>form.getAll(k).length!==1))return bad();
      const appId=form.get('appId'),revision=form.get('expectedRevision'),file=form.get('file');
      if(typeof appId!=='string'||!(/^[a-z][a-z0-9-]{0,63}$/).test(appId)||typeof revision!=='string'||
        !(/^[1-9][0-9]*$/).test(revision)||!Number.isSafeInteger(Number(revision)))return bad();
      if(!(file instanceof File)||validateIcon(file))return result(400,31010,'Invalid icon image.');
      const current=registry.get(appId);
      if(!current)return result(404,31003,'Application not found.');
      if(current.revision!==Number(revision))return result(409,31005,'Application changed. Reload and try again.');
      if(options.uploadUnavailable)return result(503,31012,'Icon storage unavailable.');
      const next:AdminApp={...current,hasIcon:true,iconUrl:`https://apps.example.com/icons/${appId}-${current.revision+1}.png`,
        revision:current.revision+1,updatedAt:new Date().toISOString()};
      registry.set(appId,next);return ok(next);
    }
    let request: Record<string,unknown>;
    try { request = JSON.parse(typeof config.data === 'string' ? config.data : '{}'); }
    catch { return bad(); }
    if (!request || typeof request !== 'object' || Array.isArray(request)) return bad();
    const path = config.url;
    const keysAllowed = (...keys: string[]) => Object.keys(request).every(key=>keys.includes(key));
    const isRevision = (v: unknown) => typeof v==='number' && Number.isSafeInteger(v) && v>=1;
    if (String(config.method).toLowerCase() !== 'post') return bad();
    if (path===routes.context) return keysAllowed()?ok({...context, permissions:options.readOnly?['APP_READ']:context.permissions}):bad();
    if (path===routes.list) {
      if(!keysAllowed('keyword','status','page','pageSize') ||
        ('keyword' in request && (typeof request.keyword!=='string'||request.keyword.length>100)) ||
        ('status' in request && request.status!=='DRAFT' && request.status!=='PUBLISHED')) return bad();
      let items = Array.from(registry.values()).sort((a,b)=>a.appId<b.appId?-1:a.appId>b.appId?1:0);
      const keyword = String(request.keyword ?? '').trim().toLowerCase();
      items = items.filter(a=>(!request.status||a.status===request.status) &&
        (!keyword||a.appId.toLowerCase().includes(keyword)||a.appName.toLowerCase().includes(keyword)));
      const page = request.page ?? 1, pageSize = request.pageSize ?? 20;
      if (typeof page !== 'number' || !Number.isSafeInteger(page)||page<1||page>1_000_000||
        typeof pageSize!=='number'||!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>100) return bad();
      return ok({items:items.slice((page-1)*pageSize,page*pageSize),total:items.length,page,pageSize});
    }
    const id = request.appId;
    if (typeof id !== 'string' || !(/^[a-z][a-z0-9-]{0,63}$/).test(id)) return bad();
    const found=registry.get(id);
    if(path===routes.detail) return keysAllowed('appId')?(found?ok(found):result(404,31003,'Application not found.')):bad();
    if(options.readOnly) return result(403,31002,'Permission denied.');
    if(path===routes.create||path===routes.update) {
      if(path===routes.update && !isRevision(request.expectedRevision)) return bad();
      if(path===routes.create&&found) return result(409,31004,'Application ID already exists.');
      if(path===routes.update&&!found) return result(404,31003,'Application not found.');
      if(found&&request.expectedRevision!==found.revision) return result(409,31005,'Application changed. Reload and try again.');
      const {appName,entryUrl,minBridgeVersion,requiredCapabilities} = request;
      const allowedKeys = ['appId','appName','entryUrl','minBridgeVersion','requiredCapabilities', ...(path===routes.update?['expectedRevision']:[])];
      if(Object.keys(request).some(key=>!allowedKeys.includes(key))||!(/^[a-z][a-z0-9-]{0,63}$/).test(id)||
        typeof appName!=='string'||!appName.trim()||appName.length>100||
        typeof entryUrl!=='string'||entryUrl.length>2048||typeof minBridgeVersion!=='string'||
        !(/^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/).test(minBridgeVersion)||
        !Array.isArray(requiredCapabilities)||requiredCapabilities.length>32||!requiredCapabilities.every(v=>typeof v==='string')||
        new Set(requiredCapabilities).size!==requiredCapabilities.length) return bad();
      if(!approved(entryUrl)) return result(200,31006,'URL origin is not approved.');
      if(requiredCapabilities.some(value=>!context.capabilityOptions.some(option=>option.value===value))) return result(200,31009,'Unsupported capability.');
      const values:AppInput={appId:id,appName:appName.trim(),entryUrl:new URL(entryUrl).href,minBridgeVersion,requiredCapabilities:sorted(requiredCapabilities)};
      if(found?.status==='PUBLISHED'&&(new URL(found.entryUrl).href!==values.entryUrl||found.minBridgeVersion!==values.minBridgeVersion||
         JSON.stringify(sorted(found.requiredCapabilities))!==JSON.stringify(values.requiredCapabilities))) {
        return result(200,31008,'Unpublish the application before changing protected configuration.');
      }
      if(found&&Object.entries(values).every(([key,value])=>JSON.stringify(found[key as keyof AdminApp])===JSON.stringify(value))) return ok(found);
      const next:AdminApp={...values, iconUrl:found?.iconUrl??defaultIconUrl, hasIcon:found?.hasIcon??false, status:found?.status??'DRAFT', revision:(found?.revision??0)+1,
        hasApprovedAudience:found?.hasApprovedAudience??condition(id),updatedAt:new Date().toISOString()};
      registry.set(id,next);return ok(next);
    }
    if(path===routes.setStatus) {
      if(!keysAllowed('appId','status','expectedRevision')||!isRevision(request.expectedRevision)||
        (request.status!=='PUBLISHED' && request.status!=='DRAFT')) return bad();
      if(!found) return result(404,31003,'Application not found.');
      if(request.expectedRevision!==found.revision) return result(409,31005,'Application changed. Reload and try again.');
      const status=request.status as AppStatus;
      if(status!=='PUBLISHED'&&status!=='DRAFT') return bad();
      if(status==='PUBLISHED') {
        if(!approved(found.entryUrl)) return result(200,31006,'URL origin is not approved.');
        if(found.requiredCapabilities.some(value=>!context.capabilityOptions.some(option=>option.value===value))) return result(200,31009,'Unsupported capability.');
        if(!found.hasApprovedAudience) return result(200,31007,'No approved audience configured.');
        if(!found.hasIcon) return result(200,31011,'Application icon required.');
      }
      if(status===found.status)return ok(found);
      const next={...found,status,revision:found.revision+1,updatedAt:new Date().toISOString()};
      registry.set(id,next);return ok(next);
    }
    return result(404,31003,'Application not found.');
  };
}
