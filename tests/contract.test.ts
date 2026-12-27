import { describe,expect,it } from 'vitest';
import contract from './contract-fixtures.json';
import { createAdminApi,createHttp } from '../src/shared/api/client';
import { routes } from '../src/shared/api/types';

describe('canonical v0.2 response examples',()=>{
  it('all seven canonical response fixtures match parsers, JSON payloads and multipart upload',async()=>{
    const http=createHttp();
    http.defaults.adapter=async config=>{
      const op=Object.entries(contract.operations).find(([,v])=>v.path===config.url)?.[1];
      if(!op)throw Error('Unexpected route: '+config.url);
      expect(config.method).toBe('post');
      if(config.url===routes.uploadIcon) {
        const form=config.data;
        expect(form).toBeInstanceOf(FormData);
        expect([...form.keys()]).toEqual(['appId','expectedRevision','file']);
        expect(form.get('appId')).toBe(contract.operations.uploadIcon.request.appId);
        expect(form.get('expectedRevision')).toBe(String(contract.operations.uploadIcon.request.expectedRevision));
        expect((form.get('file') as File).name).toBe('icon.png');
        expect(String(config.headers.getContentType())).not.toContain('application/json');
      } else expect(JSON.parse(config.data)).toEqual(op.request);
      return {config,status:op.httpStatus,statusText:'OK',headers:{},data:op.response};
    };
    const api=createAdminApi(http);
    expect(Object.values(routes).sort()).toEqual(Object.values(contract.operations).map(v=>v.path).sort());
    expect((await api.context()).departmentId).toBe(contract.operations.context.response.data.departmentId);
    await api.list(contract.operations.list.request);
    await api.detail(contract.operations.detail.request.appId);
    const draft=await api.create(contract.operations.create.request);
    expect(draft.hasIcon).toBe(false);
    const {appId,expectedRevision}=contract.operations.uploadIcon.request;
    const icon=await api.uploadIcon({appId,expectedRevision,file:new File(['mock'],'icon.png',{type:'image/png'})});
    expect(icon.hasIcon).toBe(true);
    await api.update(contract.operations.update.request);
    await api.setStatus({...contract.operations.setStatus.request,status:'PUBLISHED'});
  });
});
