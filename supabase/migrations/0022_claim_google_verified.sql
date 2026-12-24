-- claim_guest_orders 改成只認 Google 身分裡 email_verified=true 的 Email。
-- 原本信任 auth.users.email_confirmed_at：若哪天 Dashboard 把「Confirm email」關掉（autoconfirm），
-- 任何人都能用別人的 Email 註冊、領走對方的訪客訂單（姓名、電話、備註）。改成不依賴那個設定。
create or replace function claim_guest_orders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_n   integer;
begin
  if v_uid is null then return 0; end if;

  update orders set user_id = v_uid
   where user_id is null
     and lower(trim(email)) in (
       select lower(trim(i.identity_data->>'email'))
         from auth.identities i
        where i.user_id = v_uid
          and i.provider = 'google'
          and coalesce(i.identity_data->>'email_verified', '') = 'true'
          and coalesce(i.identity_data->>'email', '') <> ''
     );
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke execute on function claim_guest_orders() from public, anon;
grant execute on function claim_guest_orders() to authenticated;
