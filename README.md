# Glasses Platform 管理前端

首期應用註冊、瀏覽、編輯與上／下架管理介面。React + TypeScript + Vite，
Axios 集中處理 API envelope。公司 SSO 由實際 Gateway／後端驗證；本倉**不提供登入系統**、不保存憑證、不自行設定權限。

## 開發

Node.js 24 LTS（最低 22.12），依賴版本由 package-lock.json 固定。

```bash
npm ci
npm run dev
# http://127.0.0.1:5173
```

開發預設同源 /api 由 Vite proxy 導向 http://127.0.0.1:5080，可在本地未追蹤的 .env.local
設定 DEV_API_PROXY_TARGET。後端需另依其 README 啟用 Development fixture（禁止正式環境使用）。
獨立前端開發時設定 VITE_DEV_MOCK=true 後重啟 Vite，使用明確標示的記憶體 fixture。重整即清除資料。
fixture 模擬主要業務規則，不是正式安全驗證器；以後端權限與 URL 驗證為準。fixture 只預先核准 knowledge 的合成測試使用範圍；其他 appId 不會被上架。真實 PostgreSQL 開發環境需先建立草稿，再由 DBA 測試流程明確給予測試 audience，前端不自行授權。不使用真實公司 URL；apps.example.com 只是合約示例。
正式 build 不包含 mock 啟用路徑，無法用 mock 取代 SSO。

```bash
npm run check
npm audit --omit=dev --audit-level=high
```

## 目錄

- src/app：路由、管理殼層、SSO context 和全域視覺樣式。
- src/features/applications：應用列表、共用表單、詳細頁與上架狀態操作。
- src/shared/api：Axios 客戶端、七支接口型別、回應驗證與錯誤攔截。
- src/dev：開發 mock；僅 Vite DEV 動態匯入。
- tests：API、契約樣本及 UI 流程檢查；contract-fixtures.json 是固定 v0.2 樣本，非另一份權威規格。

權威接口文件由 glasses-platform-backend 維護。此倉只保留對應的前端 DTO、使用方式和固定測試資料。

## 正式接入的未完成條件

部署靜態 dist 並對 /applications 等路徑配置 index.html fallback；同源 Gateway 對 /api 前綴轉發至後端。
VITE_API_BASE_PATH 可指定同源路徑前綴，VITE_API_TIMEOUT_MS 可設定 1000–120000ms。無需在瀏覽器填寫 Token；
正式 SSO 的 Cookie／可信入口、CSRF、登出、重新登入導向、真實授權和後端持久化由後端/Gateway 確認。
目前 401 會立即退出管理畫面並提示重新確認公司 SSO 狀態，不虛構登入網址。前端 UI 只作操作限制，伺服器須每次驗權。
圖示管理 v0.2：create/update 不接受 iconUrl。新增草稿後可連續 multipart 上傳 PNG/JPEG/WebP（2 MiB），uploadIcon 以 current revision 更新並回傳 App；上傳失敗保留草稿，使用者需核對 detail 並明確重試。編輯與上傳是獨立操作，不自動重送；hasIcon 與 audience 同時成立才可上架。
iconUrl 為唯讀、可能短效的後端派生網址。瀏覽器預設只載入同源 HTTPS 圖片；可明確配置 VITE_ICON_ORIGIN 允許部署核准的 MinIO HTTPS origin（開發 loopback HTTP 除外）。失效或未核准來源使用本地 placeholder，不回傳簽名網址到任何寫入 API。Gateway 部署需將 CSP img-src 限制同源、blob: 與核准物件儲存來源。

## 真實瀏覽器 smoke（可選）
啟用獨立、空白的 Development PostgreSQL 資料庫與 MinIO 儲存，再啟動本地 Vite
proxy，且不得啟用前端 mock。僅限 loopback 合成資料環境；測試會新增 knowledge 草稿，實際上傳圖示、編輯、搜尋；無核准 audience 時驗證不可上架，若已由獨立測試流程核准 audience 則驗證上／下架。
```bash
npx playwright install chromium
GLASSES_BROWSER_URL=http://127.0.0.1:5173 npm run test:browser
```
可用 BROWSER_EXE 指定已安裝 Chromium。此測試需每次使用新的 fixture，不會清除任何資料。

## Platform 開發契約與資料設計

資料庫表及 ERD 由 Platform Backend 單一維護，不在本倉複製 schema：

- [PostgreSQL／MinIO 資料設計與 ERD](https://github.com/CurrentTi1024/glasses-platform-backend/tree/main/docs/database)
- [八張資料表欄位、型別、索引及約束](https://github.com/CurrentTi1024/glasses-platform-backend/blob/main/docs/database/tables.md)
- [Native APP ↔ Platform 接口](https://github.com/CurrentTi1024/glasses-platform-backend/tree/main/contracts)

APP 與管理前端只透過 Platform API 存取業務資料，不能直接連 PostgreSQL 或取得 MinIO 憑證。資料表不等於 API DTO；實作以雙方確認的契約版本為準。
