# Frontend v0.2 contract compatibility

Validated against exact backend admin v0.2 sample (copied from canonical backend contract, not independently edited): SHA-256 `2bd37cd1b584ca934e4006f542a9f41914a77c7cc26102b3ca56b3e24597ec31`.

- Existing six JSON endpoints and added multipart uploadIcon use the canonical code/message/data envelope. create/update never send iconUrl; DTO reads hasIcon and derived iconUrl, context reads SSO departmentId/departmentName.
- Draft-first create + optional sequential icon upload; failure keeps draft and user must re-read then explicitly retry. Upload and metadata revision changes are independent, not retried automatically.
- Local file/type/size validation is UX only, not a security validator. Image bytes, dimensions and object-store authorization are authoritative on backend. Rendered object URLs require configured approved origin; safe placeholder for expired/blocked URLs.
- Tests cover exact multipart fields + binary file, missing icon, revision conflict, storage failure, draft preservation and explicit retry, blocked unapproved audience, existing status workflows, and safe display origin.
- Isolated frontend check passed; full dependency audit reports zero vulnerabilities. Production bundle omits development fixture. Browser smoke script updated for v0.2 real PostgreSQL + MinIO boundary and valid synthetic PNG. Actual deployed corporate SSO untouched; no claim of production integration. See backend verification for actual storage/DB tests.

## 本次驗收（2026-12-27）

| 檢查 | 結果 |
|---|---|
| ESLint / TypeScript | PASS |
| Vitest | 3 files / 16 tests PASS |
| Vite production build | PASS |
| npm audit --omit=dev --audit-level=high | 0 vulnerabilities |
| Vite 同源 /api → Python Uvicorn → PostgreSQL 17.12 + MinIO | HTTP cross-stack PASS（Admin 7 路徑、Native 6 路徑中的實際操作、圖示、修訂、授權與上／下架） |
| Chromium 真實 v0.2 UI | 本地瀏覽器缺失，官方 CDN 下載被拒；新增 GitHub Actions browser-contract gate，待正式 CI 驗收 |

本地 MinIO 使用官方 source 的隔離 loopback 測試變體，並非未修改官方 image 或正式公司環境。GitHub Actions 的 browser-contract job 使用固定的後端契約 commit 與未修改官方 MinIO 固定 source build 與 PostgreSQL 容器，檢查真實圖示下載、建立草稿、授權 gate、編輯、no-op、列表、手機寬度與畫面錯誤。公司 SSO、iOS/眼鏡真機及內網環境需另外聯調。
