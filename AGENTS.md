# Glasses Platform frontend collaboration

Read the backend's canonical Platform Admin API v0.2 before changing this frontend.
Keep this repo scoped to admin UI; do not add Native, WebView business applications, or duplicate backend access policy.
All requests are POST and must use shared/api. Responses use code/message/data; HTTP errors differ from business warnings.
No write retry on timeout/409. Read current detail, preserve local edit, let the user choose how to reconcile.
No browser credentials or internal company data in git; isolated mocks are DEV only.
Run npm run check before a pull request. Do not claim real SSO or production readiness with synthetic tests.

Never include iconUrl in metadata writes. uploadIcon is revision-checked multipart; preserve a created draft if upload fails.
