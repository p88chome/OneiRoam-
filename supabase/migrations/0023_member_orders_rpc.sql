-- 會員讀訂單改走 my_orders()，只回會員頁要顯示的欄位。
-- 原本 "own orders select" 讓會員用 API 讀到整筆訂單（姓名、電話、IG/Line、Email、備註、繳費代碼）。
-- 訪客單是靠「填的 Email」歸戶的：客人打錯 Email 時，那個 Email 的主人登入就會拿到別人的個資。
-- 會員頁本來就只顯示編號、日期、狀態、金額、商品，所以直接把個資欄位從會員可讀範圍拿掉。
drop policy if exists "own orders select" on orders;
drop policy if exists "own oitems select" on order_items;

create or replace function my_orders()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'order_no', o.order_no,
           'created_at', o.created_at,
           'payment_status', o.payment_status,
           'fulfillment_status', o.fulfillment_status,
           'amount_type', o.amount_type,
           'total', o.total,
           'pay_amount', o.pay_amount,
           'order_items', coalesce((
             select jsonb_agg(jsonb_build_object('name', i.name, 'size', i.size, 'qty', i.qty, 'price', i.price))
               from order_items i where i.order_id = o.id), '[]'::jsonb)
         ) order by o.created_at desc), '[]'::jsonb)
    from orders o
   where auth.uid() is not null and o.user_id = auth.uid();
$$;

revoke execute on function my_orders() from public, anon;
grant execute on function my_orders() to authenticated;
