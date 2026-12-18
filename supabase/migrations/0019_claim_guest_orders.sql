-- 會員專區看不到「沒登入時下的單」（user_id 為 null）。
-- 登入後呼叫 claim_guest_orders()：把 Email 與本人「已驗證」Email 相同的訪客訂單掛到本帳號。
-- 只認 auth.users 裡已驗證的 Email（Google 登入一定已驗證），客人在表單填的 Email 不算數。
create or replace function claim_guest_orders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid   uuid := auth.uid();
  v_email text;
  v_n     integer;
begin
  if v_uid is null then return 0; end if;
  select lower(email) into v_email from auth.users
   where id = v_uid and email_confirmed_at is not null;
  if v_email is null or v_email = '' then return 0; end if;

  update orders set user_id = v_uid
   where user_id is null and lower(trim(email)) = v_email;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke execute on function claim_guest_orders() from public, anon;
grant execute on function claim_guest_orders() to authenticated;

create index if not exists orders_guest_email_idx on orders (lower(trim(email))) where user_id is null;
