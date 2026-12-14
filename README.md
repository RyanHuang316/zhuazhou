# zhuazhou — 玥玥 & 珞珞 抓週出席回覆

- 報名頁：https://ryanhuang316.github.io/zhuazhou/
- 主辦人統計頁：https://ryanhuang316.github.io/zhuazhou/admin.html

架構：GitHub Pages 靜態頁 → Sign in with Google（前端取得 ID token）→ Apps Script Web App（以擁有者身分執行，向 Google 驗證 token）→ Google Sheets。

## 一次性設定

### 1. Google Sheet + Apps Script
1. 建立一個新的 Google 試算表（例如「抓週回覆」）。
2. 「擴充功能 → Apps Script」，把 `apps-script/Code.gs` 全部貼上，取代預設內容。
3. 修改檔案最上方的設定：
   - `CLIENT_ID`：OAuth Web Client ID
   - `ADMIN_EMAILS`：能看統計頁的 Gmail（可多個）
   - `DEADLINE`：截止時間（預設 2026-12-23 23:59 台北時間）
4. 在編輯器選 `setup` 函式按「執行」，依提示授權（會建立「回覆」工作表）。
5. 「部署 → 新增部署作業 → 類型：網頁應用程式」
   - 執行身分：**我**
   - 誰可以存取：**所有人**
6. 複製部署網址（`https://script.google.com/macros/s/…/exec`）。

> 之後修改 Code.gs 要生效：「部署 → 管理部署作業 → 編輯 → 版本選『新版本』」，網址不變。

### 2. 前端設定
編輯 `assets/config.js`：`CLIENT_ID`、`API_URL`（上一步的網址），push 後即生效。

### 3. GitHub Pages
Repo → Settings → Pages → Source：Deploy from a branch → `main` / `(root)`。

## 資料欄位（工作表「回覆」）
Email、Google 名稱、稱呼、出席、大人、小孩、葷食、素食、兒童椅、留言、首次填寫、最後更新。
同一個 Google 帳號只會有一筆，重新送出會覆蓋。小孩不計入餐點，葷 + 素 = 大人。

## 修改截止日
`apps-script/Code.gs` 的 `DEADLINE`（實際生效，需重新部署新版本）與 `assets/config.js` 的 `DEADLINE`（頁面顯示）兩處一起改。
