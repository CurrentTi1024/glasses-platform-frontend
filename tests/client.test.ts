import { describe, expect, it } from 'vitest';
import { AxiosError, type AxiosAdapter } from 'axios';
import { createAdminApi, createHttp, safeBasePath, timeoutMs } from '../src/shared/api/client';
import { createMockAdapter } from '../src/dev/mock';

const iconFile = () => new File([new Uint8Array([137,80,78,71,13,10,26,10])], 'icon.png', {type:'image/png'});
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
  it('runs all seven operations against the mock and rejects stale revision', async()=>{
    const api=setup();
    expect((await api.context()).permissions).toContain('APP_WRITE');
    const draft=await api.create(fixture);
    expect(draft.status).toBe('DRAFT'); expect(draft.revision).toBe(1);
    expect((await api.list({keyword:' KNOWLEDGE '})).total).toBe(1);
    expect((await api.detail(draft.appId)).revision).toBe(1);
    await expect(api.setStatus({appId:draft.appId,status:'PUBLISHED',expectedRevision:1})).rejects.toMatchObject({code:31011});
    const withIcon=await api.uploadIcon({appId:draft.appId,expectedRevision:1,file:iconFile()});
    expect(withIcon.hasIcon).toBe(true);expect(withIcon.revision).toBe(2);
    const published=await api.setStatus({appId:draft.appId,status:'PUBLISHED',expectedRevision:2});
    expect(published.revision).toBe(3);
    const {appId,appName,entryUrl,minBridgeVersion,requiredCapabilities}=published;
    const noOp=await api.update({appId,appName,entryUrl:'https://apps.example.com:443/knowledge',minBridgeVersion,requiredCapabilities,expectedRevision:3});
    expect(noOp.revision).toBe(3); expect(noOp.entryUrl).toBe(entryUrl);
    await expect(api.update({appId,appName,entryUrl,minBridgeVersion,requiredCapabilities,expectedRevision:1})).rejects.toMatchObject({status:409,code:31005,severity:'error'});
    await expect(api.update({appId,appName,entryUrl:'https://apps.example.com/new',minBridgeVersion,requiredCapabilities,expectedRevision:3})).rejects.toMatchObject({status:200,code:31008,severity:'warning'});
    const updated=await api.update({appId,appName:'更新名稱',entryUrl,minBridgeVersion,requiredCapabilities,expectedRevision:3});
    expect(updated.appName).toBe('更新名稱'); expect(updated.revision).toBe(4);
    const replace=await api.uploadIcon({appId,expectedRevision:4,file:iconFile()});
    expect(replace.revision).toBe(5); expect(replace.appName).toBe('更新名稱');
    expect((await api.setStatus({appId,status:'DRAFT',expectedRevision:5})).revision).toBe(6);
  });
  it('keeps draft after invalid, failed or conflicting icon uploads',async()=>{
    const api=setup(createMockAdapter({uploadUnavailable:true}));
    const draft=await api.create(fixture);
    expect(draft.hasIcon).toBe(false);
    await expect(api.uploadIcon({appId:draft.appId,expectedRevision:1,file:new File(['oops'],'icon.svg',{type:'image/svg+xml'})})).rejects.toMatchObject({status:400,code:31010});
    await expect(api.uploadIcon({appId:draft.appId,expectedRevision:2,file:iconFile()})).rejects.toMatchObject({status:409,code:31005});
    await expect(api.uploadIcon({appId:draft.appId,expectedRevision:1,file:iconFile()})).rejects.toMatchObject({status:503,code:31012,uncertain:true});
    expect((await api.detail(draft.appId)).hasIcon).toBe(false);
    expect((await api.detail(draft.appId)).revision).toBe(1);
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
    calls=0;
    await expect(setup(flaky).uploadIcon({appId:'knowledge',expectedRevision:1,file:iconFile()})).rejects.toMatchObject({status:0,uncertain:true});
    expect(calls).toBe(1);
  });
  it('denies read-only writes and emits expiry signal',async()=>{
    await expect(setup(createMockAdapter({readOnly:true})).create(fixture)).rejects.toMatchObject({status:403});
    await expect(setup(createMockAdapter({signedOut:true})).context()).rejects.toMatchObject({status:401,code:31001});
  });
});
