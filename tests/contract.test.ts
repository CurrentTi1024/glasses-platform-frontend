import { describe,expect,it } from 'vitest';
import contract from './contract-fixtures.json';
import { createAdminApi,createHttp } from '../src/shared/api/client';
import { routes } from '../src/shared/api/types';

describe('canonical v0.1 response examples',()=>{
  it('all six canonical response fixtures match frontend parsers and requested routes',async()=>{
    const http=createHttp();
    http.defaults.adapter=async config=>{
      const op=Object.entries(contract.operations).find(([,v])=>v.path===config.url)?.[1];
      if(!op)throw Error('Unexpected route: '+config.url);
      expect(config.method).toBe('post');
      expect(JSON.parse(config.data)).toEqual(op.request);
      return {config,status:op.httpStatus,statusText:'OK',headers:{},data:op.response};
    };
    const api=createAdminApi(http);
    expect(Object.values(routes).sort()).toEqual(Object.values(contract.operations).map(v=>v.path).sort());
    await api.context();
    await api.list(contract.operations.list.request);
    await api.detail(contract.operations.detail.request.appId);
    await api.create(contract.operations.create.request);
    await api.update(contract.operations.update.request);
    await api.setStatus({...contract.operations.setStatus.request,status:'PUBLISHED'});
  });
});
