# Frontend quality and integration evidence

Verified on isolated cloud Linux, Node 24.24.0 and the backend's explicitly enabled Development admin fixture. No company identity, production services, or actual user data were used.

| Check | Result |
|---|---|
| npm run lint | pass |
| npm run typecheck | pass |
| Vitest | 3 test files, 13 tests passed |
| Vite production build | pass; fixture identifiers absent from generated bundle |
| Full npm audit | 0 reported vulnerabilities after patched dependencies and Playwright installation |
| Actual Chromium + Vite same-origin proxy + backend Development/SQLite fixture | pass, 2 runs; final run includes normalized no-op revision, stale-input guard, create/publish/edit/unpublish, list/search, mobile document width and 0 page errors |

Review corrections: (1) valid ID `new` no longer collides with the create route; unsaved edits block status changes, (2) normalized no-op update resets the form independently of revision; cancel disabled during mutation; mock's sensitive URL checks and request structure tightened, (3) canonical URL/default-port equality avoids false protected-configuration changes. Frontend tests also verify readonly, expired identity, unknown status, HTTP vs business error, stale revision and read-only retry rules. The actual backend remains the authoritative policy boundary; browser mock is deliberately not a production security validator.

Browser smoke script uses a fresh loopback-only registry and real fixture. See README for reproducible steps. Production SSO, actual policy and enterprise deployment are unverified; no production readiness claim.

## 合併後 CI 回歸

PR CI 已通過，但同一 tree 合併 main 後，UI 測試在 no-op 儲存後讀取 input 已更新的瞬間，早於 dirty/busy 狀態恢復。修正測試為等待 input 值及下架按鈕真正可操作；保留原有斷言，不增加固定等待且不更改產品實作。其餘操作也等待按鈕/欄位的真實就緒狀態。本機 UI suite 連續 10/10 輪全數通過；完整 lint、typecheck、13/13 tests、build 再次通過。遠端修正 PR 與 main CI 另由 GitHub Actions 驗證。
