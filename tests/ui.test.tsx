// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { App } from '../src/app/App';
import { createAdminApi, createHttp } from '../src/shared/api/client';
import { createMockAdapter } from '../src/dev/mock';
import { safeIconUrl, validateIcon } from '../src/features/applications/AppIcon';
import { type AdminApi } from '../src/shared/api/types';

afterEach(cleanup);
const iconFile = () => new File([new Uint8Array([137,80,78,71,13,10,26,10])], 'icon.png', {type:'image/png'});
function setup(opts:Parameters<typeof createMockAdapter>[0]={},route='/applications'){
  const http=createHttp(); http.defaults.adapter=createMockAdapter(opts);
  const api=createAdminApi(http);
  return {api,renderApp:(value:AdminApi=api)=>render(<MemoryRouter initialEntries={[route]}><App api={value}/></MemoryRouter>)};
}
describe('icon file and display safety',()=>{
  it('accepts the specified file types and size, and permits only configured display origins',()=>{
    expect(validateIcon(iconFile())).toBeUndefined();
    expect(validateIcon(new File(['bad'],'x.svg',{type:'image/svg+xml'}))).toMatch(/PNG/);
    expect(validateIcon(new File([new Uint8Array(2*1024*1024+1)],'big.png',{type:'image/png'}))).toMatch(/2 MiB/);
    expect(safeIconUrl('https://assets.example.com/icon.png?X-Amz-Signature=abc','https://assets.example.com')).toBe('https://assets.example.com/icon.png?X-Amz-Signature=abc');
    expect(safeIconUrl('https://assets.example.com.evil.test/icon.png','https://assets.example.com')).toBeUndefined();
    expect(safeIconUrl('https://user@assets.example.com/icon.png','https://assets.example.com')).toBeUndefined();
    expect(safeIconUrl('javascript:alert(1)','https://assets.example.com')).toBeUndefined();
  });
});
describe('admin workflow',()=>{
  it('creates, publishes, edits and unpublishes an application',async()=>{
    const {renderApp}=setup();renderApp();
    fireEvent.click(await screen.findByRole('link',{name:/新增應用/}));
    fireEvent.change(await screen.findByLabelText(/應用 ID/),{target:{value:'knowledge'}});
    fireEvent.change(screen.getByLabelText(/應用名稱/),{target:{value:'知識庫'}});
    fireEvent.change(screen.getByLabelText(/應用入口/),{target:{value:'https://apps.example.com/knowledge'}});
    fireEvent.click(screen.getByLabelText('文字顯示'));
    fireEvent.change(screen.getByLabelText('選擇圖示檔案'),{target:{files:[iconFile()]}});
    fireEvent.click(screen.getByRole('button',{name:'建立草稿'}));
    expect(await screen.findByRole('heading',{name:'知識庫'})).toBeTruthy();
    await waitFor(()=>expect((screen.getByRole('button',{name:'上架應用'}) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole('button',{name:'上架應用'}));
    fireEvent.click(screen.getByRole('button',{name:'確認上架'}));
    await screen.findByText('已上架應用。');
    await waitFor(()=>{
      expect((screen.getByLabelText(/應用入口/) as HTMLInputElement).disabled).toBe(true);
      expect((screen.getByLabelText(/應用名稱/) as HTMLInputElement).disabled).toBe(false);
    });
    fireEvent.change(screen.getByLabelText(/應用名稱/),{target:{value:'新知識庫'}});
    expect((screen.getByRole('button',{name:'下架應用'}) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button',{name:'儲存變更'}));
    await screen.findByText('已儲存變更。');
    expect(screen.getByRole('heading',{name:'新知識庫'})).toBeTruthy();
    await waitFor(()=>expect((screen.getByRole('button',{name:'下架應用'}) as HTMLButtonElement).disabled).toBe(false));
    // A normalized no-op may return the same revision; reset the form independently.
    fireEvent.change(screen.getByLabelText(/應用名稱/),{target:{value:'  新知識庫  '}});
    fireEvent.click(screen.getByRole('button',{name:'儲存變更'}));
    await waitFor(()=>{
      expect((screen.getByLabelText(/應用名稱/) as HTMLInputElement).value).toBe('新知識庫');
      expect((screen.getByRole('button',{name:'下架應用'}) as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByRole('button',{name:'下架應用'}));
    fireEvent.click(screen.getByRole('button',{name:'確認下架'}));
    await screen.findByText('已下架應用。');
    await waitFor(()=>expect((screen.getByLabelText(/應用入口/) as HTMLInputElement).disabled).toBe(false));
  });
  it('opens the detail route for a valid app ID named new',async()=>{
    setup().renderApp();
    fireEvent.click(await screen.findByRole('link',{name:/新增應用/}));
    fireEvent.change(await screen.findByLabelText(/應用 ID/),{target:{value:'new'}});
    fireEvent.change(screen.getByLabelText(/應用名稱/),{target:{value:'新應用'}});
    fireEvent.change(screen.getByLabelText(/應用入口/),{target:{value:'https://apps.example.com/new'}});
    fireEvent.click(screen.getByRole('button',{name:'建立草稿'}));
    await screen.findByRole('heading',{name:'新應用'});
    expect(screen.queryByRole('heading',{name:'新增應用'})).toBeNull();
  });
  it('keeps a draft and permits explicit icon retry when initial upload fails',async()=>{
    const {api,renderApp}=setup();
    const originalUpload=api.uploadIcon;
    vi.spyOn(api,'uploadIcon').mockImplementationOnce(async()=>{throw new Error('storage offline');});
    const createSpy=vi.spyOn(api,'create');
    renderApp();
    fireEvent.click(await screen.findByRole('link',{name:/新增應用/}));
    fireEvent.change(await screen.findByLabelText(/應用 ID/),{target:{value:'knowledge'}});
    fireEvent.change(screen.getByLabelText(/應用名稱/),{target:{value:'草稿'}});
    fireEvent.change(screen.getByLabelText(/應用入口/),{target:{value:'https://apps.example.com/knowledge'}});
    fireEvent.change(screen.getByLabelText('選擇圖示檔案'),{target:{files:[iconFile()]}});
    fireEvent.click(screen.getByRole('button',{name:'建立草稿'}));
    await screen.findByText(/草稿已建立，圖示上傳未確認/);
    expect((await api.detail('knowledge')).hasIcon).toBe(false);
    expect((screen.getByRole('button',{name:'上架應用'}) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('選擇圖示檔案'),{target:{files:[iconFile()]}});
    fireEvent.click(screen.getByRole('button',{name:'上傳圖示'}));
    await screen.findByText('已更新圖示。');
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(api.uploadIcon).toHaveBeenLastCalledWith(expect.objectContaining({expectedRevision:1}));
    expect((await api.detail('knowledge')).hasIcon).toBe(true);
    vi.mocked(api.uploadIcon).mockImplementation(originalUpload);
  });
  it('read-only and unauthenticated contexts do not expose writes',async()=>{
    const first=setup({readOnly:true});first.renderApp();
    await screen.findByRole('heading',{name:'應用程式'});
    expect(screen.queryByRole('link',{name:/新增應用/})).toBeNull();
    cleanup();
    setup({signedOut:true}).renderApp();
    expect(await screen.findByRole('heading',{name:'登入已失效'})).toBeTruthy();
    expect(screen.queryByRole('link',{name:/新增應用/})).toBeNull();
  });
  it('keeps stale edit text, fetches latest revision, and requires explicit reconciliation',async()=>{
    const {api,renderApp}=setup({},'/applications/knowledge/detail');
    const initial=await api.create({appId:'knowledge',appName:'舊名稱',entryUrl:'https://apps.example.com/knowledge',minBridgeVersion:'1.0.0',requiredCapabilities:[]});
    const detail=vi.spyOn(api,'detail');renderApp();
    await screen.findByRole('heading',{name:'舊名稱'});
    const {appId,entryUrl,minBridgeVersion,requiredCapabilities}=initial;
    await api.update({appId,appName:'另一管理員',entryUrl,minBridgeVersion,requiredCapabilities,expectedRevision:1});
    fireEvent.change(screen.getByLabelText(/應用名稱/),{target:{value:'我的輸入'}});
    fireEvent.click(screen.getByRole('button',{name:'儲存變更'}));
    await screen.findByRole('button',{name:'載入最新資料'});
    expect((screen.getByLabelText(/應用名稱/) as HTMLInputElement).value).toBe('我的輸入');
    expect((screen.getByRole('button',{name:'儲存變更'}) as HTMLButtonElement).disabled).toBe(true);
    expect(detail).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button',{name:'載入最新資料'}));
    await waitFor(()=>expect((screen.getByLabelText(/應用名稱/) as HTMLInputElement).value).toBe('另一管理員'));
  });
  it('blocks publication without approved audience and unknown future states',async()=>{
    const seed={appId:'other',appName:'另一應用',entryUrl:'https://apps.example.com/other',iconUrl:'https://apps.example.com/icon.svg',
      minBridgeVersion:'1.0.0',requiredCapabilities:[],status:'DRAFT',revision:1,hasIcon:true,hasApprovedAudience:false,updatedAt:'2026-12-27T07:00:00Z'};
    setup({seed:[seed]},'/applications/other/detail').renderApp();
    expect((await screen.findByRole('button',{name:'上架應用'}) as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    setup({seed:[{...seed,status:'FUTURE'}]},'/applications/other/detail').renderApp();
    await screen.findByText(/應用狀態未知/);
    expect(screen.queryByRole('button',{name:'儲存變更'})).toBeNull();
    expect(screen.queryByRole('button',{name:'上架應用'})).toBeNull();
  });
});
