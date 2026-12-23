-- 穿搭實驗室的換裝設定（settings.tryon）含「隱藏中商品」的 id 與去背圖網址 → 不給外部讀。
-- 前台只讀 build 產生的 data/styling.json（已過濾隱藏商品）；後台走 "admin write settings"（for all，含 select）；
-- build 用 service key。沒有公開頁面在執行時讀 settings。
drop policy if exists "public read settings" on settings;
create policy "public read settings" on settings
  for select using (key not in ('deploy_hook_url', 'deploy_hook_url_staging', 'tryon'));
