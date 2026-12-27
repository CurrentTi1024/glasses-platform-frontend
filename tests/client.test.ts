import { describe, expect, it } from 'vitest';
import { AxiosError, type AxiosAdapter } from 'axios';
import { createAdminApi, createHttp, safeBasePath, timeoutMs } from '../src/shared/api/client';
import { createMockAdapter } from '../src/dev/mock';

const fixture = {appId:'knowledge',appName:'知識庫',entryUrl:'https://apps.example.com/knowledge',
  minBridgeVersion:'1.0.0',requiredCapabilities:['display']};
function setup(adapter: AxiosAdapter = createMockAdapter()) {
  const http=createHttp(); http.defaults.adapter=adapter; return createAdminApi(http);
}
describe('contract client',()=>{
  it('prohibits cross-origin or path traversal base paths',()=> {
    for(const v of ['https://other.example.com','//other.example.com','/foo/../bar','/foo?key=1','/foo\\bar']) expect(()=>safeBasePath(v)).toThrow();
    expect(safeBasePath('/platform/')).toBe('/platform');
    expect(()=>timeoutMs('0')).toThrow();
  });
  it('runs all six operations against the mock and rejects stale revision', async()=>{
    const api=setup();
    expect((await api.context()).permissions).toContain('APP_WRITE');
    const draft=await api.create(fixture);
    expect(draft.status).toBe('DRAFT'); expect(draft.revision).toBe(1);
    expect((await api.list({keyword:' KNOWLEDGE '})).total).toBe(1);
    expect((await api.detail(draft.appId)).revision).toBe(1);
    const published=await api.setStatus({appId:draft.appId,status:'PUBLISHED',expectedRevision:1});
    expect(published.revision).toBe(2);
    const {appId,appName,iconUrl,entryUrl,minBridgeVersion,requiredCapabilities}=published;
    const noOp=await api.update({appId,appName,iconUrl,entryUrl:'https://apps.example.com:443/knowledge',minBridgeVersion,requiredCapabilities,expectedRevision:2});
    expect(noOp.revision).toBe(2); expect(noOp.entryUrl).toBe(entryUrl);
    await expect(api.update({appId,appName,iconUrl,entryUrl,minBridgeVersion,requiredCapabilities,expectedRevision:1})).rejects.toMatchObject({status:409,code:31005,severity:'error'});
    await expect(api.update({appId,appName,iconUrl,entryUrl:'https://apps.example.com/new',minBridgeVersion,requiredCapabilities,expectedRevision:2})).rejects.toMatchObject({status:200,code:31008,severity:'warning'});
    const updated=await api.update({appId,appName:'更新名稱',iconUrl,entryUrl,minBridgeVersion,requiredCapabilities,expectedRevision:2});
    expect(updated.appName).toBe('更新名稱'); expect(updated.revision).toBe(3);
    expect((await api.setStatus({appId,status:'DRAFT',expectedRevision:3})).revision).toBe(4);
  });
  it('rejects sensitive query and fragment keys in a synthetic fixture URL',async()=>{
    const api=setup();
    await expect(api.create({...fixture,entryUrl:'https://apps.example.com/knowledge?token=abc?x=1'})).rejects.toMatchObject({code:31006});
    await expect(api.create({...fixture,entryUrl:'https://apps.example.com/knowledge#/help?ticket=abc'})).rejects.toMatchObject({code:31006});
  });
  it('requires approved audience',async()=>{
    const api=setup();
    const draft=await api.create({...fixture,appId:'another-app'});
    expect(draft.hasApprovedAudience).toBe(false);
    await expect(api.setStatus({appId:draft.appId,status:'PUBLISHED',expectedRevision:1})).rejects.toMatchObject({code:31007,severity:'warning'});
  });
  it('rejects HTML gateway errors and non-200 responses',async()=>{
    const fake = (status:number,data:unknown):AxiosAdapter=>async config=>({config,status,statusText:'',headers:{},data});
    await expect(setup(fake(200,'<html>login</html>')).context()).rejects.toMatchObject({status:200,code:null,severity:'error'});
    await expect(setup(fake(401,'<html>login</html>')).context()).rejects.toMatchObject({status:401,severity:'error'});
    await expect(setup(fake(201,{code:0,message:'success',data:{}})).context()).rejects.toMatchObject({status:201,severity:'error'});
  });
  it('retries reads only on transport failure, never writes',async()=>{
    const good=createMockAdapter();
    let calls=0;
    const flaky:AxiosAdapter=async config=>{ calls++;if(calls===1)throw new AxiosError('connection lost','ERR_NETWORK',config);return good(config); };
    await setup(flaky).context();expect(calls).toBe(2);
    calls=0;
    await expect(setup(flaky).create(fixture)).rejects.toMatchObject({status:0,uncertain:true});
    expect(calls).toBe(1);
  });
  it('denies read-only writes and emits expiry signal',async()=>{
    await expect(setup(createMockAdapter({readOnly:true})).create(fixture)).rejects.toMatchObject({status:403});
    await expect(setup(createMockAdapter({signedOut:true})).context()).rejects.toMatchObject({status:401,code:31001});
  });
});
