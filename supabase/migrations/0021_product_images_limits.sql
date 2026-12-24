-- product-images bucket：只收圖片、單檔上限 20MB（防止誤傳影片／超大檔）。
-- 後台上傳一律先壓縮（≤2000px WebP/JPEG）；去背圖 ≤1600px WebP/PNG。壓縮失敗才會傳原檔，手機原圖約 3–12MB。
update storage.buckets
set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/avif'],
    file_size_limit = 20971520
where id = 'product-images';
