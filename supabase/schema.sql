-- =====================================================================
-- Boafo ERP — 云端数据库（Supabase / PostgreSQL），与华宝进销存在同一个项目中，但数据完全分开（全部使用 bf_ 前缀）。
-- 用法：Supabase 后台 → SQL Editor → 粘贴全文 → Run。可重复执行（只新增、不破坏数据）。
-- 安全原则：所有表开启 RLS 且不开放直接读写；网页只能调用下面的 security definer 函数（RPC），函数内校验登录、职位权限矩阵和审核状态。
-- 本文件不含任何真实密码或密钥。
-- =====================================================================
create extension if not exists pgcrypto;

create table if not exists bf_users(
  id text primary key default 'U'||substr(md5(random()::text),1,10),
  code text, name text not null, role text not null, pos text, wh text default 'W1', active boolean default true,
  is_admin boolean default false, pw_hash text not null, seq bigint, created_at timestamptz default now(),
  constraint bf_users_role_check check (role in ('chair','gm','ops','buyer','sales','field','keeper','acct','cashier','clerk')));
create unique index if not exists bf_users_code on bf_users(code);
create table if not exists bf_sessions(token text primary key default encode(gen_random_bytes(24),'hex'), user_id text references bf_users(id) on delete cascade, device text, created_at timestamptz default now(), last_seen timestamptz default now());
create sequence if not exists bf_seq;
create table if not exists bf_docs(k text not null, id text not null, d jsonb not null, u bigint not null default 0, by_user text, seq bigint not null default nextval('bf_seq'), updated_at timestamptz default now(), primary key(k,id));
create index if not exists bf_docs_seq on bf_docs(seq);
create table if not exists bf_codes(code text primary key, created_at timestamptz default now(), used_at timestamptz, used_by text);
create table if not exists bf_audit(id bigserial primary key, at timestamptz default now(), user_id text, action text, k text, doc_id text, detail jsonb);
create table if not exists bf_platform(id int primary key default 1 check (id=1), pw_hash text not null);
create table if not exists bf_fail(device text primary key, n int default 0, until timestamptz);
create table if not exists bf_flags(k text primary key, at timestamptz default now());
alter table bf_users enable row level security; alter table bf_sessions enable row level security; alter table bf_docs enable row level security;
alter table bf_codes enable row level security; alter table bf_audit enable row level security; alter table bf_platform enable row level security;
alter table bf_fail enable row level security; alter table bf_flags enable row level security;
create or replace function bf_users_touch() returns trigger language plpgsql as $$ begin new.seq := nextval('bf_seq'); return new; end $$;
drop trigger if exists bf_users_touch on bf_users;
create trigger bf_users_touch before insert or update on bf_users for each row execute function bf_users_touch();

-- ---------- 内部函数 ----------
create or replace function bf_me_row(p_token text) returns bf_users
language plpgsql security definer set search_path=public, extensions as $$
declare v bf_users;
begin
  select usr.* into v from bf_sessions s join bf_users usr on usr.id=s.user_id where s.token=p_token and s.last_seen > now()-interval '30 days' and usr.active;
  if v.id is null then raise exception '登录已过期，请重新登录 / Session expired, please sign in again'; end if;
  update bf_sessions set last_seen=now() where token=p_token;
  return v;
end $$;
create or replace function bf_user_json(u bf_users) returns jsonb language sql immutable as $$
  select jsonb_build_object('id',u.id,'code',u.code,'name',u.name,'role',u.role,'wh',u.wh,'active',u.active,'admin',coalesce(u.is_admin,false),'pos',u.pos) $$;
create or replace function bf_role_of(p_code text) returns text language sql immutable as $$
  select case when p_code ~ '^\d{6}(-\d{1,3})?$' then case split_part(p_code,'-',1) when '111111' then 'chair' when '111112' then 'gm' when '222222' then 'buyer' when '333333' then 'sales'
    when '444444' then 'keeper' when '555555' then 'acct' when '666666' then 'cashier' when '777777' then 'field' when '888888' then 'ops' when '999999' then 'clerk' end end $$;

-- ---------- 权限矩阵（与网页 erp_core.js 的 DEF_PERM 完全一致；总经理在“权限设置”里修改的保存在 settings.app.perm） ----------
create or replace function bf_default_perm() returns jsonb language sql immutable as $$ select '{"ops":{"po":"q,check,uncheck,print,export","pur":"q,check,uncheck,print,export","so":"q,check,uncheck,print,export","sal":"q,check,uncheck,print,export","tf":"q,check,uncheck,print,export","oi":"q,check,uncheck,print,export","oo":"q,check,uncheck,print,export","ca":"q,check,uncheck,print,export","pd":"q,export","stock":"q,export","rec":"q,check,uncheck,print,export","pay":"q,check,uncheck,print,export","inc":"q,check,uncheck,print,export","exp":"q,check,uncheck,print,export","cus":"q,export","sup":"q,export","goods":"q,export","wh":"q","staff":"q","acc":"q","setup":"q","rpt_pu":"q,print,export","rpt_sa":"q,print,export","rpt_inv":"q,print,export","rpt_fund":"q,print,export","cost":"q","param":"q","log":"q","backup":"q","vehicle":"q"},"buyer":{"po":"q,add,edit,del,check,uncheck,print,export","pur":"q,add,edit,del,check,uncheck,print,export","sup":"q,add,edit,del,export","goods":"q,add,edit,export","stock":"q,export","rpt_pu":"q,print,export","rpt_inv":"q","cost":"q","oi":"q","vehicle":"q,add","pay":"q"},"clerk":{"po":"q,add,edit,print","pur":"q,add,edit,print","so":"q,add,edit,print","sal":"q,add,edit,print","goods":"q","stock":"q","cus":"q","sup":"q","vehicle":"q,add"},"sales":{"so":"q,add,edit,del,check,uncheck,print,export","sal":"q,add,edit,del,check,uncheck,print,export","cus":"q,add,edit,del,export","goods":"q","stock":"q","rpt_sa":"q,print,export","rec":"q,add,print","staff":"q"},"field":{"so":"q,add,edit,del,print","sal":"q,add,edit,print","cus":"q,add,edit","goods":"q","stock":"q","rpt_sa":"q"},"keeper":{"tf":"q,add,edit,del,check,uncheck,print,export","oi":"q,add,edit,del,check,uncheck,print,export","oo":"q,add,edit,del,check,uncheck,print,export","pd":"q,add,export","stock":"q,export","goods":"q,add,edit","wh":"q,add,edit","pur":"q,print","sal":"q,print","po":"q","so":"q","rpt_inv":"q,print,export","vehicle":"q,add"},"acct":{"po":"q,check,uncheck,print,export","pur":"q,check,uncheck,print,export","so":"q,check,uncheck,print,export","sal":"q,check,uncheck,print,export","tf":"q,check,uncheck,print,export","oi":"q,check,uncheck,print,export","oo":"q,check,uncheck,print,export","ca":"q,add,edit,del,check,uncheck,print,export","pd":"q,export","stock":"q,export","rec":"q,add,edit,del,check,uncheck,print,export","pay":"q,add,edit,del,check,uncheck,print,export","inc":"q,add,edit,del,check,uncheck,print,export","exp":"q,add,edit,del,check,uncheck,print,export","cus":"q,export","sup":"q,export","goods":"q,export","wh":"q","staff":"q","acc":"q,add,edit,del","setup":"q,add,edit,del","rpt_pu":"q,print,export","rpt_sa":"q,print,export","rpt_inv":"q,print,export","rpt_fund":"q,print,export","cost":"q","param":"q,edit","log":"q","backup":"q","vehicle":"q"},"cashier":{"rec":"q,add,edit,print,export","pay":"q,add,edit,print,export","inc":"q,add,edit,print","exp":"q,add,edit,print","acc":"q","rpt_fund":"q,print,export","cus":"q","sup":"q"}}'::jsonb $$;
create or replace function bf_perm(me bf_users, p_mod text, p_act text default 'q') returns boolean
language plpgsql stable security definer set search_path=public, extensions as $$
declare s jsonb; v_key text := me.role; raw jsonb;
begin
  if me.role in ('chair','gm') then return true; end if;
  select t.d into s from bf_docs t where t.k='settings' and t.id='app';
  if me.pos is not null and exists(select 1 from jsonb_array_elements(coalesce(s->'positions','[]'::jsonb)) x where x->>'id'=me.pos and x->>'role'=me.role) then v_key := me.pos; end if;
  raw := coalesce(s->'perm'->v_key, s->'perm'->me.role, bf_default_perm()->me.role, '{}'::jsonb);
  return coalesce(p_act = any(string_to_array(coalesce(raw->>p_mod,''),',')), false);
end $$;
create or replace function bf_bill_mod(t text) returns text language sql immutable as $$
  select case t when 'PO' then 'po' when 'PUR' then 'pur' when 'PURR' then 'pur' when 'SO' then 'so' when 'SAL' then 'sal' when 'SALR' then 'sal' when 'TF' then 'tf'
    when 'OI' then 'oi' when 'OO' then 'oo' when 'CA' then 'ca' when 'REC' then 'rec' when 'PAY' then 'pay' when 'INC' then 'inc' when 'EXP' then 'exp' end $$;

-- 谁能看到哪条数据：单据按“查询”权限；聊天只发给成员；请假只给本人和审批人；日志只给有权限的人
create or replace function bf_doc_visible(me bf_users, k text, d jsonb) returns boolean
language plpgsql stable security definer set search_path=public, extensions as $$
begin
  if k in ('chat','msg') then return jsonb_typeof(d->'mem')<>'array' or (d->'mem') ? me.id; end if;
  if k='bill' then return coalesce(d->>'del','false')='true' or bf_perm(me,bf_bill_mod(d->>'type'),'q'); end if;
  if k='log' then return bf_perm(me,'log','q') or coalesce(me.is_admin,false); end if;
  if k='leave' then return d->>'by'=me.id or me.role in ('chair','gm','ops') or (me.role='sales' and exists(select 1 from bf_users u where u.id=d->>'by' and u.role='field')); end if;
  return true;
end $$;

-- 写入规则：新增 / 修改 / 删除 / 审核 / 反审核分别检查权限；已审核的单据只能反审核（参照 ERP：审核后不可修改、不可删除）
create or replace function bf_flow_ok(me bf_users, p_k text, d jsonb, p_has boolean, od jsonb) returns boolean
language plpgsql stable security definer set search_path=public, extensions as $$
declare m text; ck text[] := array['checked','checkBy','checkAt','u','_q','closed']; ar text; reviewer text; ns text := d->>'status'; os text := od->>'status';
begin
  if p_k='users' then return false; end if;
  if p_k='bill' then
    m := bf_bill_mod(d->>'type'); if m is null then return false; end if;
    if p_has and bf_bill_mod(od->>'type') is distinct from m then return false; end if;
    if not p_has then return bf_perm(me,m,'add') and not coalesce((d->>'checked')::boolean,false) and not coalesce((d->>'del')::boolean,false) and d->>'by'=me.id; end if;
    if coalesce((od->>'checked')::boolean,false) then
      if (d - ck) is distinct from (od - ck) then return false; end if;
      if not coalesce((d->>'checked')::boolean,false) then return bf_perm(me,m,'uncheck'); end if;
      return d->'closed' is not distinct from od->'closed' or bf_perm(me,m,'edit');
    end if;
    if coalesce((d->>'del')::boolean,false) then return bf_perm(me,m,'del'); end if;
    if coalesce((d->>'checked')::boolean,false) then return (d - ck) is not distinct from (od - ck) and bf_perm(me,m,'check'); end if;
    return bf_perm(me,m,'edit') and d->>'by' is not distinct from od->>'by';
  end if;
  if coalesce(me.is_admin,false) and p_k in ('products','partners','wh') then return true; end if;
  if p_k='products' then return bf_perm(me,'goods',case when coalesce((d->>'del')::boolean,false) then 'del' when p_has then 'edit' else 'add' end); end if;
  if p_k='partners' then return bf_perm(me,case when d->>'type'='sup' then 'sup' else 'cus' end,case when coalesce((d->>'del')::boolean,false) then 'del' when p_has then 'edit' else 'add' end); end if;
  if p_k in ('wh','staff','account','cat','unit','paymode') then
    m := case p_k when 'wh' then 'wh' when 'staff' then 'staff' when 'account' then 'acc' else 'setup' end;
    return bf_perm(me,m,case when coalesce((d->>'del')::boolean,false) then 'del' when p_has then 'edit' else 'add' end);
  end if;
  if p_k='settings' then
    if me.role in ('chair','gm') or coalesce(me.is_admin,false) then return true; end if;
    return bf_perm(me,'param','edit') and d->'perm' is not distinct from od->'perm' and d->'positions' is not distinct from od->'positions' and d->'plan' is not distinct from od->'plan';
  end if;
  if p_k='log' then return not p_has and d->>'user'=me.id; end if;
  if p_k='msg' then return not p_has or od->>'by'=me.id; end if;
  if p_k='chat' then return not p_has or jsonb_typeof(od->'mem')<>'array' or (od->'mem') ? me.id; end if;
  if p_k='read' then return true; end if;
  if p_k='profile' then return d->>'id'=me.id; end if;
  if p_k='vehicle' then return bf_perm(me,'vehicle','add') and (not p_has or od->>'by'=me.id or me.role in ('chair','gm')); end if;
  if p_k='leave' then
    if not p_has then return me.role<>'chair' and d->>'by'=me.id and ns='submitted' and (d->>'days')::numeric>=1; end if;
    select role into ar from bf_users where id=od->>'by';
    reviewer := case when ar='gm' then 'chair' when ar='ops' then 'gm' when ar='field' and not(od ? 'salesApproval') then 'sales' when (od->>'days')::numeric<=3 then 'ops' else 'gm' end;
    if os is distinct from 'submitted' or od->>'by'=me.id or (me.role<>reviewer and me.role<>'chair') then return false; end if;
    if (d - array['status','approval','salesApproval','reject','u','_q']) is distinct from (od - array['status','approval','salesApproval','reject','u','_q']) then return false; end if;
    return ns in ('approved','rejected','submitted');
  end if;
  return false;
end $$;

-- ---------- 登录 / 退出 / 改密码 ----------
create or replace function bf_login(p_pw text, p_role text default null, p_device text default null, p_uid text default null) returns jsonb
language plpgsql security definer set search_path=public, extensions as $$
declare v bf_users; t text; f bf_fail; dev text := left(coalesce(p_device,'?'),120);
begin
  select * into f from bf_fail where device=dev;
  if f.until is not null and f.until > now() then return jsonb_build_object('error','尝试次数过多，请 1 分钟后再试 / Too many attempts, try again in a minute'); end if;
  select * into v from bf_users where active and (p_role is null or role=p_role) and (p_uid is null or id=p_uid) and pw_hash = crypt(p_pw, pw_hash) order by created_at limit 1;
  if v.id is null then
    insert into bf_fail(device,n) values(dev,1) on conflict(device) do update set n=bf_fail.n+1, until=case when bf_fail.n+1>=5 then now()+interval '1 minute' else null end;
    perform pg_sleep(0.5);
    return jsonb_build_object('error','职位或密码不正确，或账号已停用 / Wrong position or password, or account disabled');
  end if;
  delete from bf_fail where device=dev;
  insert into bf_sessions(user_id,device) values(v.id,dev) returning token into t;
  insert into bf_audit(user_id,action) values(v.id,'login');
  return jsonb_build_object('token',t,'user',bf_user_json(v));
end $$;
create or replace function bf_logout(p_token text) returns void language sql security definer set search_path=public, extensions as $$ delete from bf_sessions where token=p_token $$;
create or replace function bf_change_pw(p_token text, p_old text, p_new text) returns void
language plpgsql security definer set search_path=public, extensions as $$
declare v bf_users;
begin
  v := bf_me_row(p_token);
  if v.pw_hash <> crypt(p_old,v.pw_hash) then raise exception '原密码不正确 / Current password is wrong'; end if;
  if length(p_new) < 6 then raise exception '新密码至少 6 位 / At least 6 characters'; end if;
  update bf_users set pw_hash=crypt(p_new,gen_salt('bf')) where id=v.id;
  delete from bf_sessions where user_id=v.id and token<>p_token;
  insert into bf_audit(user_id,action) values(v.id,'change_pw');
end $$;
create or replace function bf_update_me(p_token text, p_name text, p_wh text) returns jsonb
language plpgsql security definer set search_path=public, extensions as $$
declare v bf_users;
begin v := bf_me_row(p_token); update bf_users set name=coalesce(nullif(trim(p_name),''),name), wh=coalesce(p_wh,wh) where id=v.id returning * into v; return bf_user_json(v); end $$;

-- ---------- 同步：拉取（增量，只给有权限看的数据）/ 提交（逐条校验） ----------
create or replace function bf_pull(p_token text, p_since bigint) returns jsonb
language plpgsql security definer set search_path=public, extensions as $$
declare v_me bf_users; v_rows jsonb; v_max bigint;
begin
  v_me := bf_me_row(p_token);
  select coalesce(jsonb_agg(jsonb_build_object('k',x.k,'d',x.d) order by x.seq) filter (where bf_doc_visible(v_me,x.k,x.d)),'[]'::jsonb), coalesce(max(x.seq),p_since)
    into v_rows, v_max from (select t.k,t.d,t.seq from bf_docs t where t.seq > p_since order by t.seq limit 2000) x;
  return jsonb_build_object('seq',v_max,'rows',v_rows,'users',(select coalesce(jsonb_agg(bf_user_json(y) order by y.created_at),'[]'::jsonb) from bf_users y));
end $$;
create or replace function bf_push(p_token text, p_ops jsonb) returns jsonb
language plpgsql security definer set search_path=public, extensions as $$
declare v_me bf_users; op jsonb; v_k text; v_id text; v_d jsonb; v_u bigint; n_ok int:=0; rej jsonb:='[]'::jsonb; v_old bigint; v_has boolean; v_plan jsonb; v_od jsonb;
begin
  v_me := bf_me_row(p_token);
  perform pg_advisory_xact_lock(hashtext('bf_push_business'));
  for op in select * from jsonb_array_elements(p_ops) loop
    v_k := op->>'k'; v_id := op->>'id'; v_d := op->'d'; if v_d is not null and v_id is not null then v_d := jsonb_set(v_d,'{id}',to_jsonb(v_id)); end if; v_u := coalesce((v_d->>'u')::bigint,0);
    if v_k is null or v_id is null or v_d is null or v_k not in ('settings','wh','products','partners','cat','unit','staff','account','paymode','bill','log','chat','msg','read','leave','profile','vehicle') then rej := rej || jsonb_build_array(v_id); continue; end if;
    if v_k='settings' and v_id not in ('app') then rej := rej || jsonb_build_array(v_id); continue; end if;
    v_has := null; v_od := null;
    select true, t.u, t.d into v_has, v_old, v_od from bf_docs t where t.k=v_k and t.id=v_id;
    if v_k='settings' then v_plan := v_od->'plan'; v_d := (v_d - 'plan') || jsonb_build_object('plan',coalesce(v_plan,'{"limit":1}'::jsonb)); end if;
    if not coalesce(v_has,false) and v_k in ('msg','leave','log','bill','vehicle') then v_d := jsonb_set(v_d,'{by}',to_jsonb(v_me.id)); end if;
    if v_k='log' then v_d := jsonb_set(v_d,'{user}',to_jsonb(v_me.id)); end if;
    if coalesce(v_has,false) and v_old > v_u then n_ok:=n_ok+1; continue; end if;
    if coalesce(v_has,false) and (v_od - array['u','_q']) = (v_d - array['u','_q']) then n_ok:=n_ok+1; continue; end if;   -- 网络重试：同一次提交不重复处理
    if not coalesce(bf_flow_ok(v_me,v_k,v_d,coalesce(v_has,false),v_od),false) then rej := rej || jsonb_build_array(v_id); continue; end if;
    -- 两台设备同时开单可能生成相同单号：服务器发现重复时自动加后缀（-2、-3…），同步后各设备显示同一个单号
    if v_k='bill' and v_d->>'no' is not null and exists(select 1 from bf_docs t where t.k='bill' and t.id<>v_id and t.d->>'no'=v_d->>'no') then
      v_d := jsonb_set(v_d,'{no}',to_jsonb((v_d->>'no')||'-'||(select count(*)+1 from bf_docs t where t.k='bill' and t.id<>v_id and (t.d->>'no'=v_d->>'no' or t.d->>'no' like (v_d->>'no')||'-%'))));
    end if;
    if coalesce(v_has,false) then
      update bf_docs t set d=v_d, u=v_u, by_user=v_me.id, seq=nextval('bf_seq'), updated_at=now() where t.k=v_k and t.id=v_id;
    else
      insert into bf_docs(k,id,d,u,by_user) values(v_k,v_id,v_d,v_u,v_me.id);
    end if;
    if v_k='bill' then insert into bf_audit(user_id,action,k,doc_id,detail) values(v_me.id,'put',v_k,v_id,jsonb_build_object('no',v_d->>'no','checked',v_d->'checked','del',v_d->'del')); end if;
    n_ok := n_ok+1;
  end loop;
  if jsonb_array_length(rej)>0 then raise exception '审核状态已变化或没有权限，请同步后重试 / Approval changed or permission denied: %',rej; end if;
  return jsonb_build_object('ok',n_ok,'rejected',rej);
end $$;

-- ---------- 账号管理（董事长 / 总经理 / 被授权的人） ----------
create or replace function bf_admin_user(p_token text, p_user jsonb, p_pw text default null) returns jsonb
language plpgsql security definer set search_path=public, extensions as $$
declare a bf_users; v_id text := nullif(p_user->>'id',''); v_code text := trim(p_user->>'code'); v_role text; v_pw text;
begin
  a := bf_me_row(p_token);
  if a.role not in ('chair','gm') and not coalesce(a.is_admin,false) then raise exception '没有后台权限 / No backend access'; end if;
  v_role := coalesce(nullif(p_user->>'role',''), case when v_id is null then bf_role_of(v_code) else (select role from bf_users where id=v_id) end);
  if v_role not in ('chair','gm','ops','buyer','sales','field','keeper','acct','cashier','clerk') then raise exception '请选择职位 / Choose a position'; end if;
  if a.role <> 'chair' and (v_role='chair' or exists(select 1 from bf_users where id=v_id and role='chair')) then raise exception '董事长账号只能由董事长修改 / Only the chairman can edit chairman accounts'; end if;
  if v_id = a.id and v_role <> a.role then raise exception '不能修改自己的职位 / You cannot change your own position'; end if;
  if exists(select 1 from bf_users where id=v_id and role='chair') and (v_role<>'chair' or not coalesce((p_user->>'active')::boolean,true)) and not exists(select 1 from bf_users where id<>v_id and role='chair' and active) then raise exception '至少要保留一个可登录的董事长 / Keep at least one active chairman'; end if;
  if v_id is null then
    if bf_role_of(v_code) is null then raise exception '账号代码格式：部门代码或“部门代码-序号”，如 444444-1'; end if;
    if exists(select 1 from bf_users where code=v_code) then raise exception '这个账号代码已存在 / Code already exists'; end if;
    v_pw := coalesce(nullif(p_pw,''), '666666'); if length(v_pw) < 6 then raise exception '密码至少 6 位 / At least 6 characters'; end if;
    insert into bf_users(code,name,role,pos,wh,active,pw_hash,is_admin) values(v_code,p_user->>'name',v_role,nullif(p_user->>'pos',''),coalesce(p_user->>'wh','W1'),coalesce((p_user->>'active')::boolean,true),crypt(v_pw,gen_salt('bf')),
      a.role='chair' and v_role not in ('chair','gm') and coalesce((p_user->>'admin')::boolean,false));
  else
    if v_id=a.id and not coalesce((p_user->>'active')::boolean,true) then raise exception '不能停用自己的账号 / You cannot disable yourself'; end if;
    if p_pw is not null and length(p_pw) < 6 then raise exception '密码至少 6 位 / At least 6 characters'; end if;
    update bf_users set name=coalesce(p_user->>'name',name), role=v_role, pos=case when v_id=a.id then pos else nullif(p_user->>'pos','') end, wh=coalesce(p_user->>'wh',wh), active=coalesce((p_user->>'active')::boolean,true),
      pw_hash=case when p_pw is null then pw_hash else crypt(p_pw,gen_salt('bf')) end,
      is_admin=case when v_role in ('chair','gm') then false when a.role='chair' then coalesce((p_user->>'admin')::boolean,false) else is_admin end where id=v_id;
    if p_pw is not null or not coalesce((p_user->>'active')::boolean,true) then delete from bf_sessions where user_id=v_id; end if;
  end if;
  insert into bf_audit(user_id,action,detail) values(a.id,'admin_user',jsonb_build_object('code',coalesce(v_code,v_id)));
  return jsonb_build_object('users',(select jsonb_agg(bf_user_json(x) order by x.created_at) from bf_users x));
end $$;
create or replace function bf_set_plan(p_token text, p_platform_pw text, p_plan jsonb) returns jsonb
language plpgsql security definer set search_path=public, extensions as $$
declare a bf_users; h text; v_plan jsonb; v_d jsonb;
begin
  a := bf_me_row(p_token);
  select pw_hash into h from bf_platform where id=1;
  if h is null or h <> crypt(p_platform_pw,h) then perform pg_sleep(0.5); raise exception '平台密码不正确 / Wrong platform password'; end if;
  v_plan := jsonb_build_object('limit',greatest(1,least(99,coalesce((p_plan->>'limit')::int,1))));
  select d into v_d from bf_docs where k='settings' and id='app';
  v_d := coalesce(v_d,'{"id":"app"}'::jsonb) || jsonb_build_object('plan',v_plan,'u',(extract(epoch from now())*1000)::bigint);
  insert into bf_docs(k,id,d,u,by_user) values('settings','app',v_d,(v_d->>'u')::bigint,a.id) on conflict(k,id) do update set d=excluded.d,u=excluded.u,by_user=excluded.by_user,seq=nextval('bf_seq'),updated_at=now();
  return v_plan;
end $$;
-- 重新初始化：清空单据、商品、往来单位、条码档案和日志（账号、仓库、设置、基础类别、聊天保留）
create or replace function bf_reset(p_token text, p_confirm text) returns jsonb
language plpgsql security definer set search_path=public, extensions as $$
declare a bf_users; n int; v_u bigint := (extract(epoch from now())*1000)::bigint;
begin
  a := bf_me_row(p_token);
  if a.role not in ('chair','gm') then raise exception '只有董事长 / 总经理可以重新初始化 / Only the chairman or GM can reinitialise'; end if;
  if p_confirm <> '清空' then raise exception '请输入“清空”确认 / Type the confirmation'; end if;
  update bf_docs set d=jsonb_build_object('id',id,'del',true,'u',v_u), u=v_u, by_user=a.id, seq=nextval('bf_seq'), updated_at=now() where k in ('bill','log','products','partners','vehicle') and coalesce(d->>'del','false')<>'true';
  get diagnostics n = row_count;
  insert into bf_audit(user_id,action,detail) values(a.id,'reset',jsonb_build_object('docs',n));
  return jsonb_build_object('cleared',n);
end $$;
create or replace function bf_head(p_token text) returns bigint language sql stable security definer set search_path=public, extensions as $$
  select case when exists(select 1 from bf_sessions s join bf_users u on u.id=s.user_id where s.token=p_token and u.active and s.last_seen > now()-interval '30 days')
    then greatest(coalesce((select max(seq) from bf_docs),0),coalesce((select max(seq) from bf_users),0)) else -1 end $$;
create or replace function bf_positions() returns jsonb language sql stable security definer set search_path=public, extensions as $$
  select coalesce((select jsonb_agg(jsonb_build_object('id',x->>'id','dept',x->>'dept','role',x->>'role','n',x->'n','del',x->'del')) from bf_docs t, jsonb_array_elements(coalesce(t.d->'positions','[]'::jsonb)) x where t.k='settings' and t.id='app'),'[]'::jsonb) $$;
create or replace function bf_staff() returns jsonb language sql stable security definer set search_path=public, extensions as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'role',role,'pos',pos) order by created_at),'[]'::jsonb) from bf_users where active $$;
create or replace function bf_reset_all_pw(p_token text, p_pw text) returns jsonb language plpgsql security definer set search_path=public, extensions as $$
declare a bf_users;
begin
  a := bf_me_row(p_token);
  if a.role <> 'chair' then raise exception '只有董事长可以统一重设密码 / Only the chairman can do this'; end if;
  if length(coalesce(p_pw,'')) < 6 then raise exception '密码至少 6 位 / At least 6 characters'; end if;
  update bf_users set pw_hash=crypt(p_pw,gen_salt('bf'));
  insert into bf_audit(user_id,action) values(a.id,'reset_all_pw');
  return jsonb_build_object('users',(select jsonb_agg(bf_user_json(x) order by x.created_at) from bf_users x));
end $$;
create or replace function bf_gen_codes(p_platform_pw text, p_n int default 1) returns jsonb
language plpgsql security definer set search_path=public, extensions as $$
declare h text; out jsonb := '[]'::jsonb; c text; k int;
begin
  select pw_hash into h from bf_platform where id=1;
  if h is null or h <> crypt(p_platform_pw,h) then perform pg_sleep(0.5); raise exception '平台密码不正确 / Wrong platform password'; end if;
  for k in 1..greatest(1,least(50,coalesce(p_n,1))) loop c := 'BF'||upper(substr(translate(encode(gen_random_bytes(12),'base64'),'+/=01OIl',''),1,8)); insert into bf_codes(code) values(c) on conflict do nothing; out := out || to_jsonb(c); end loop;
  return out;
end $$;
create or replace function bf_redeem_code(p_token text, p_code text) returns jsonb
language plpgsql security definer set search_path=public, extensions as $$
declare a bf_users; c bf_codes; v_d jsonb; v_lim int;
begin
  a := bf_me_row(p_token);
  if a.role not in ('chair','gm') and not coalesce(a.is_admin,false) then raise exception '没有后台权限 / No backend access'; end if;
  select * into c from bf_codes where code=upper(trim(p_code)) for update;
  if c.code is null then perform pg_sleep(0.5); raise exception '开通码不正确 / Invalid activation code'; end if;
  if c.used_at is not null then raise exception '这个开通码已经用过了 / This code has already been used'; end if;
  update bf_codes set used_at=now(), used_by=a.id where code=c.code;
  select d into v_d from bf_docs where k='settings' and id='app';
  v_lim := greatest(1,coalesce((v_d->'plan'->>'limit')::int,1)) + 1;
  v_d := coalesce(v_d,'{"id":"app"}'::jsonb) || jsonb_build_object('plan',jsonb_build_object('limit',v_lim),'u',(extract(epoch from now())*1000)::bigint);
  insert into bf_docs(k,id,d,u,by_user) values('settings','app',v_d,(v_d->>'u')::bigint,a.id) on conflict(k,id) do update set d=excluded.d,u=excluded.u,by_user=excluded.by_user,seq=nextval('bf_seq'),updated_at=now();
  return jsonb_build_object('limit',v_lim);
end $$;
create or replace function bf_set_platform_pw(p_pw text) returns text language plpgsql security definer set search_path=public, extensions as $$
begin if length(p_pw) < 8 then raise exception '平台密码至少 8 位'; end if;
  insert into bf_platform(id,pw_hash) values(1,crypt(p_pw,gen_salt('bf'))) on conflict(id) do update set pw_hash=excluded.pw_hash; return '平台密码已设置 / Platform password set'; end $$;

-- ---------- 首次使用：从华宝进销存 v1.15 导入基础资料（只执行一次） ----------
-- 导入：账号（原密码不变）、职位、公司设置、仓库、商品（含条码、价格、当前库存作为期初）、客户、供应商、商品条码档案。
-- 单据、财务、物流、考勤、聊天记录不导入（Boafo 是新的账套）。往来期初余额按华宝的已出库未收 / 已入库未付估算，请导入后在往来单位资料里核对。
create or replace function bf_import_from_jxc() returns text
language plpgsql security definer set search_path=public, extensions as $$
declare v_u bigint := (extract(epoch from now())*1000)::bigint; s jsonb; n_p int:=0; n_c int:=0; n_u int:=0; r record; cat_id text; cats jsonb := '{}'::jsonb; v_open jsonb;
begin
  if exists(select 1 from bf_flags where k='import_jxc') then return '已导入过，未重复执行 / Already imported'; end if;
  if to_regclass('public.jxc_docs') is null then return '没有找到华宝进销存数据 / No ChinaPaw Stock data found'; end if;
  -- 账号
  insert into bf_users(id,code,name,role,pos,wh,active,is_admin,pw_hash,created_at)
    select id,code,name,role,pos,wh,active,coalesce(is_admin,false),pw_hash,created_at from jxc_users j where not exists(select 1 from bf_users b where b.id=j.id or b.code=j.code);
  get diagnostics n_u = row_count;
  -- 公司设置、职位、门店名额
  select d into s from jxc_docs where k='settings' and id='app';
  insert into bf_docs(k,id,d,u) values('settings','app',jsonb_build_object('id','app','base',coalesce(s->>'base','GHS'),'country',coalesce(s->>'country','GH'),'co',coalesce(s->'co','{"zh":"","en":""}'::jsonb),
      'positions',coalesce(s->'positions','[]'::jsonb),'plan',coalesce(s->'plan','{"limit":1}'::jsonb),'perm','{}'::jsonb,
      'sys',jsonb_build_object('qtyPlaces',2,'pricePlaces',2,'amountPlaces',2,'valMethod','mavg','checkStock',true,'enableTax',false,'taxRate',0,'startDate',to_char(now(),'YYYY-MM-DD')),'u',v_u),v_u)
    on conflict(k,id) do update set d=bf_docs.d || jsonb_build_object('co',excluded.d->'co','positions',excluded.d->'positions','plan',excluded.d->'plan','base',excluded.d->'base'), seq=nextval('bf_seq');
  -- 仓库
  insert into bf_docs(k,id,d,u) select 'wh',id,jsonb_build_object('id',id,'code',lpad(row_number() over (order by id)::text,2,'0'),'n',coalesce(d->'n',to_jsonb(id)),'city',d->'city','u',v_u),v_u from jxc_docs where k='wh' and coalesce(d->>'del','false')<>'true' on conflict(k,id) do nothing;
  -- 商品类别（华宝的分类是商品上的文字）
  for r in select distinct coalesce(d->'cat'->>'zh',d->>'cat') zh, coalesce(d->'cat'->>'en',d->'cat'->>'zh',d->>'cat') en from jxc_docs where k='products' and coalesce(d->>'del','false')<>'true' and coalesce(d->'cat'->>'zh',d->>'cat','')<>'' loop
    cat_id := 'CG'||substr(md5(r.zh),1,8); cats := cats || jsonb_build_object(r.zh,cat_id);
    insert into bf_docs(k,id,d,u) values('cat',cat_id,jsonb_build_object('id',cat_id,'type','goods','n',jsonb_build_object('zh',r.zh,'en',coalesce(r.en,r.zh)),'u',v_u),v_u) on conflict do nothing;
  end loop;
  -- 商品：当前库存（按仓库）作为期初，单位成本取商品成本价
  for r in select p.id, p.d from jxc_docs p where p.k='products' and coalesce(p.d->>'del','false')<>'true' loop
    select coalesce(jsonb_agg(jsonb_build_object('wh',wh,'qty',q,'uc',coalesce((r.d->>'cost')::numeric,0))),'[]'::jsonb) into v_open from (
      select m.d->>'wh' wh, sum(coalesce((m.d->>'qty')::numeric,0)) q from jxc_docs m where m.k='moves' and m.d->>'pid'=r.id and coalesce(m.d->>'del','false')<>'true' and coalesce(m.d->>'quality','')<>'hold' group by m.d->>'wh') x where abs(q)>0.000001;
    insert into bf_docs(k,id,d,u) values('products',r.id,jsonb_build_object('id',r.id,'code',r.d->>'code','bar',r.d->>'bar','n',r.d->'n','unit',r.d->'unit','spec','',
      'cat',coalesce(cats->>coalesce(r.d->'cat'->>'zh',r.d->>'cat'),''),'retail',coalesce((r.d->'prices'->>'retail')::numeric,(r.d->>'price')::numeric,0),'wholesale',coalesce((r.d->'prices'->>'wholesale')::numeric,0),'vip',coalesce((r.d->'prices'->>'vip')::numeric,0),
      'purchase',coalesce((r.d->>'cost')::numeric,0),'min',coalesce((r.d->>'min')::numeric,0),'max',coalesce((r.d->>'max')::numeric,0),'photo',r.d->'photo','thumb',r.d->'thumb','wh','W1','opening',v_open,'u',v_u),v_u) on conflict(k,id) do nothing;
    n_p := n_p+1;
  end loop;
  -- 客户 / 供应商（期初余额：客户 = 已出库销售单金额 − 已核对收款；供应商 = 已入库采购单金额 − 已付款；均为估算，请核对）
  for r in select p.id, p.d from jxc_docs p where p.k='partners' and coalesce(p.d->>'del','false')<>'true' loop
    insert into bf_docs(k,id,d,u) values('partners',r.id,jsonb_build_object('id',r.id,'type',coalesce(r.d->>'type','cus'),'code',coalesce(r.d->>'code',''),'n',r.d->'n','phone',r.d->>'phone','addr',coalesce(r.d->'city'->>'zh',r.d->>'addr',''),'level','retail',
      'openBal',greatest(0,round(case when coalesce(r.d->>'type','cus')='cus' then
          coalesce((select sum((select coalesce(sum(coalesce((i->>'qty')::numeric,0)*coalesce((i->>'price')::numeric,0)),0) from jsonb_array_elements(so.d->'items') i)) from jxc_docs so where so.k='so' and so.d->>'cus'=r.id and so.d->>'status' in ('shipped','done') and coalesce(so.d->>'del','false')<>'true'),0)
          - coalesce((select sum(coalesce((f.d->>'amount')::numeric,0)) from jxc_docs f join jxc_docs so on so.k='so' and so.id=f.d->>'ref' where f.k='fin' and f.d->>'type'='rcv' and f.d->>'status'='verified' and so.d->>'cus'=r.id and so.d->>'status' in ('shipped','done')),0)
        else
          coalesce((select sum((select coalesce(sum(coalesce((i->>'qty')::numeric,0)*coalesce((i->>'price')::numeric,0)),0) from jsonb_array_elements(po.d->'items') i)) from jxc_docs po where po.k='po' and po.d->>'sup'=r.id and po.d->>'status' in ('received','done') and coalesce(po.d->>'del','false')<>'true'),0)
          - coalesce((select sum(coalesce((f.d->>'amount')::numeric,0)) from jxc_docs f join jxc_docs po on po.k='po' and po.id=f.d->>'ref' where f.k='fin' and f.d->>'type'='pay' and f.d->>'status'='paid' and po.d->>'sup'=r.id and po.d->>'status' in ('received','done')),0)
        end,2)),'openPre',0,'note','从华宝进销存导入 / imported','u',v_u),v_u) on conflict(k,id) do nothing;
    n_c := n_c+1;
  end loop;
  -- 商品条码档案（车辆铭牌识别结果）
  insert into bf_docs(k,id,d,u) select 'vehicle',id,d||jsonb_build_object('u',v_u),v_u from jxc_docs where k='vehicle' and d->>'status'='saved' and coalesce(d->>'del','false')<>'true' on conflict(k,id) do nothing;
  insert into bf_flags(k) values('import_jxc');
  return format('已导入：账号 %s 个，商品 %s 个，客户和供应商 %s 个 / Imported: %s accounts, %s items, %s partners',n_u,n_p,n_c,n_u,n_p,n_c);
end $$;
-- 没有华宝数据时：创建 10 个部门账号（初始密码 666666）和基础设置
create or replace function bf_bootstrap() returns text
language plpgsql security definer set search_path=public, extensions as $$
declare r record; v_u bigint := (extract(epoch from now())*1000)::bigint;
begin
  if exists(select 1 from bf_users) then return '已有账号，未做改动 / Accounts already exist'; end if;
  for r in select * from (values ('111111','董事长','chair'),('111112','总经理','gm'),('888888','运营经理','ops'),('222222','采购主管','buyer'),('999999','内勤','clerk'),('333333','销售经理','sales'),('777777','外勤人员','field'),('444444','仓库主管','keeper'),('555555','会计','acct'),('666666','出纳','cashier')) v(code,name,role) loop
    insert into bf_users(code,name,role,pw_hash) values(r.code,r.name,r.role,crypt('666666',gen_salt('bf')));
  end loop;
  insert into bf_docs(k,id,d,u) values('settings','app',jsonb_build_object('id','app','base','GHS','plan',jsonb_build_object('limit',1),'perm','{}'::jsonb,'positions','[]'::jsonb,'sys',jsonb_build_object('qtyPlaces',2,'pricePlaces',2,'amountPlaces',2,'valMethod','mavg','checkStock',true,'startDate',to_char(now(),'YYYY-MM-DD')),'u',v_u),v_u) on conflict do nothing;
  insert into bf_docs(k,id,d,u) values('wh','W1',jsonb_build_object('id','W1','code','01','n',jsonb_build_object('zh','总仓','en','Main warehouse'),'u',v_u),v_u) on conflict do nothing;
  return '已创建 10 个部门账号，初始密码 666666 / 10 department accounts created, password 666666';
end $$;
-- 基础类别、结算账户、结算方式（缺少时补齐，不覆盖）
create or replace function bf_seed_base() returns void language plpgsql security definer set search_path=public, extensions as $$
declare v_u bigint := (extract(epoch from now())*1000)::bigint; r record;
begin
  for r in select * from (values ('paymode','PM_cash','现金','Cash',null),('paymode','PM_bank','银行转账','Bank transfer',null),('paymode','PM_momo','手机钱包 MoMo','Mobile money (MoMo)',null),('paymode','PM_cheque','支票','Cheque',null),
     ('cat','C01','零售客户','Retail customers','cus'),('cat','C02','批发客户','Wholesale customers','cus'),('cat','S01','本地供应商','Local suppliers','sup'),('cat','S02','国外供应商','Overseas suppliers','sup'),
     ('cat','I01','利息收入','Interest income','inc'),('cat','I02','其他收入','Other income','inc'),('cat','E01','房租水电','Rent & utilities','exp'),('cat','E02','工资','Salaries','exp'),('cat','E03','交通差旅','Travel & transport','exp'),
     ('cat','E04','办公费','Office expenses','exp'),('cat','E05','通讯网络','Phone & internet','exp'),('cat','E06','运费清关','Freight & customs','exp'),('cat','E07','其他支出','Other expenses','exp')) v(k,id,zh,en,t) loop
    insert into bf_docs(k,id,d,u) values(r.k,r.id,jsonb_strip_nulls(jsonb_build_object('id',r.id,'type',r.t,'n',jsonb_build_object('zh',r.zh,'en',r.en),'u',v_u)),v_u) on conflict do nothing;
  end loop;
  insert into bf_docs(k,id,d,u) values('account','A1',jsonb_build_object('id','A1','code','1001','kind','cash','openBal',0,'n',jsonb_build_object('zh','现金','en','Cash'),'u',v_u),v_u),('account','A2',jsonb_build_object('id','A2','code','1002','kind','bank','openBal',0,'n',jsonb_build_object('zh','银行存款','en','Bank'),'u',v_u),v_u),('account','A3',jsonb_build_object('id','A3','code','1003','kind','momo','openBal',0,'n',jsonb_build_object('zh','手机钱包','en','Mobile money'),'u',v_u),v_u) on conflict do nothing;
end $$;
revoke execute on function bf_bootstrap(), bf_import_from_jxc(), bf_seed_base(), bf_set_platform_pw(text), bf_me_row(text) from public, anon, authenticated;

-- ---------- 推送：手机后台通知（FCM）与网页推送（Web Push），与华宝进销存相同的推送机制，独立的队列 ----------
create table if not exists bf_push_tokens(device_token text primary key,user_id text not null references bf_users(id) on delete cascade,updated_at timestamptz not null default now(),expires_at timestamptz not null default now()+interval '30 days');
create table if not exists bf_push_events(id bigserial primary key,event_key text unique not null,recipients text[] not null,body text not null default '您有新的消息或待处理单据，请打开查看',created_at timestamptz not null default now(),sent_at timestamptz,last_error text,leased_until timestamptz,attempts int not null default 0);
create table if not exists bf_push_config(id int primary key check(id=1),endpoint text not null,webhook_secret text not null,gateway_anon_key text);
create table if not exists bf_web_push_keys(id int primary key check(id=1),public_key text not null,private_key text not null);
create table if not exists bf_web_push_subscriptions(endpoint text primary key,user_id text not null references bf_users(id) on delete cascade,subscription jsonb not null,expires_at timestamptz not null default now()+interval '90 days');
alter table bf_push_tokens enable row level security; alter table bf_push_events enable row level security; alter table bf_push_config enable row level security;
alter table bf_web_push_keys enable row level security; alter table bf_web_push_subscriptions enable row level security;
revoke all on bf_push_tokens,bf_push_events,bf_push_config,bf_web_push_keys,bf_web_push_subscriptions from anon,authenticated;
do $$ begin execute 'grant all on bf_push_tokens,bf_push_events,bf_push_config,bf_web_push_keys,bf_web_push_subscriptions to service_role'; execute 'grant usage,select on sequence bf_push_events_id_seq to service_role'; exception when undefined_object then raise notice 'service_role not present (local test)'; end $$;
create or replace function bf_claim_push(p_limit int default 10) returns setof bf_push_events language sql security definer set search_path=public,extensions as $$
  with picked as (select id from bf_push_events where sent_at is null and (leased_until is null or leased_until<now()) order by id limit greatest(1,least(30,p_limit)) for update skip locked)
  update bf_push_events e set leased_until=now()+interval '90 seconds',attempts=e.attempts+1 from picked where e.id=picked.id returning e.* $$;
create or replace function bf_register_push(p_token text,p_device_token text) returns void language plpgsql security definer set search_path=public,extensions as $$
declare u bf_users; begin u:=bf_me_row(p_token); if length(p_device_token)<30 or length(p_device_token)>4096 then raise exception 'Invalid device token'; end if;
  insert into bf_push_tokens(device_token,user_id) values(p_device_token,u.id) on conflict(device_token) do update set user_id=u.id,updated_at=now(),expires_at=now()+interval '30 days'; end $$;
create or replace function bf_unregister_push(p_token text,p_device_token text) returns void language plpgsql security definer set search_path=public,extensions as $$
declare u bf_users; begin u:=bf_me_row(p_token); delete from bf_push_tokens where device_token=p_device_token and user_id=u.id; end $$;
create or replace function bf_web_push_identity(p_token text) returns text language plpgsql security definer set search_path=public,extensions as $$ declare u bf_users; begin u:=bf_me_row(p_token); return u.id; end $$;
create or replace function bf_register_web_push(p_token text,p_subscription jsonb) returns void language plpgsql security definer set search_path=public,extensions as $$
declare u bf_users; e text:=p_subscription->>'endpoint'; h text;
begin
  u:=bf_me_row(p_token); h:=lower(split_part(split_part(e,'://',2),'/',1));
  if length(e)>4096 or e not like 'https://%' or not(h='fcm.googleapis.com' or h='updates.push.services.mozilla.com' or h='web.push.apple.com' or h like '%.push.apple.com' or h like '%.notify.windows.com') or length(coalesce(p_subscription#>>'{keys,p256dh}','')) not between 80 and 100 or length(coalesce(p_subscription#>>'{keys,auth}','')) not between 20 and 30 then raise exception 'Invalid push subscription'; end if;
  insert into bf_web_push_subscriptions(endpoint,user_id,subscription) values(e,u.id,p_subscription) on conflict(endpoint) do update set user_id=u.id,subscription=excluded.subscription,expires_at=now()+interval '90 days';
end $$;
create or replace function bf_unregister_web_push(p_token text,p_endpoint text) returns void language plpgsql security definer set search_path=public,extensions as $$
declare u bf_users; begin u:=bf_me_row(p_token); delete from bf_web_push_subscriptions where endpoint=p_endpoint and user_id=u.id; end $$;
-- 通知对象：聊天成员；新单据 → 有审核权限的人；单据被审核 → 制单人；新订单 → 能生成购货 / 销货单的人；请假 → 审批人 / 申请人
create or replace function bf_queue_push() returns trigger language plpgsql security definer set search_path=public,extensions as $$
declare targets text[]; mem jsonb; m text; ar text; reviewer text;
begin
  if NEW.k='msg' then
    if TG_OP<>'INSERT' or coalesce((NEW.d->>'rc')::boolean,false) then return NEW; end if;
    if NEW.d->>'ch'='C_all' then mem:=null; else select d->'mem' into mem from bf_docs where k='chat' and id=NEW.d->>'ch'; if mem is null or jsonb_typeof(mem)<>'array' or not(mem ? (NEW.d->>'by')) then return NEW; end if; end if;
    select array_agg(id) into targets from bf_users where active and id<>coalesce(NEW.d->>'by','') and (mem is null or mem ? id);
  elsif NEW.k='bill' then
    m := bf_bill_mod(NEW.d->>'type'); if m is null or coalesce((NEW.d->>'del')::boolean,false) then return NEW; end if;
    if TG_OP='INSERT' then
      select array_agg(u.id) into targets from bf_users u where u.active and u.id<>coalesce(NEW.d->>'by','') and (bf_perm(u,m,'check') or (NEW.d->>'type'='PO' and bf_perm(u,'pur','add')) or (NEW.d->>'type'='SO' and bf_perm(u,'sal','add')));
    elsif coalesce((NEW.d->>'checked')::boolean,false) and not coalesce((OLD.d->>'checked')::boolean,false) then
      select array_agg(id) into targets from bf_users where active and id=NEW.d->>'by' and id<>coalesce(NEW.d->>'checkBy','');
    else return NEW; end if;
  elsif NEW.k='leave' then
    if TG_OP='UPDATE' and NEW.d->>'status' is not distinct from OLD.d->>'status' and NEW.d->'salesApproval' is not distinct from OLD.d->'salesApproval' then return NEW; end if;
    if NEW.d->>'status'='submitted' then
      select role into ar from bf_users where id=NEW.d->>'by';
      reviewer := case when ar='gm' then 'chair' when ar='ops' then 'gm' when ar='field' and not(NEW.d ? 'salesApproval') then 'sales' when (NEW.d->>'days')::numeric<=3 then 'ops' else 'gm' end;
      select array_agg(id) into targets from bf_users where active and role in (reviewer,'chair') and id<>NEW.d->>'by';
    else select array_agg(id) into targets from bf_users where active and id=NEW.d->>'by'; end if;
  else return NEW; end if;
  if coalesce(array_length(targets,1),0)>0 then insert into bf_push_events(event_key,recipients) values(NEW.k||':'||NEW.id||':'||NEW.seq,targets) on conflict(event_key) do nothing; end if;
  return NEW;
end $$;
drop trigger if exists bf_queue_push on bf_docs;
create trigger bf_queue_push after insert or update on bf_docs for each row execute function bf_queue_push();
revoke all on function bf_claim_push(int) from public,anon,authenticated;
do $$ begin execute 'grant execute on function bf_claim_push(int) to service_role'; exception when undefined_object then null; end $$;

-- ---------- 聊天文件（每个 10 MB 以内，只给聊天成员）与请假公示 ----------
create table if not exists bf_chat_files(id text primary key default gen_random_uuid()::text, owner_id text not null, ch text not null, name text not null, mime text not null, bytes bytea not null, created_at timestamptz not null default now(),check(octet_length(bytes) between 1 and 10485760));
alter table bf_chat_files enable row level security;
revoke all on bf_chat_files from public,anon,authenticated;
create index if not exists bf_chat_files_owner_date on bf_chat_files(owner_id,created_at);
create or replace function bf_file_upload(p_token text,p_ch text,p_name text,p_type text,p_data text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare me bf_users; c jsonb; f bf_chat_files; raw bytea;
begin
  me:=bf_me_row(p_token); select d into c from bf_docs where k='chat' and id=p_ch;
  if p_ch<>'C_all' and (c is null or not coalesce(bf_doc_visible(me,'chat',c),false)) then raise exception 'Chat access denied'; end if;
  if p_data is null or length(p_data)>13981016 or length(trim(coalesce(p_name,''))) not between 1 and 240 then raise exception 'File limit: 10MB'; end if;
  raw:=decode(p_data,'base64'); if octet_length(raw) not between 1 and 10485760 then raise exception 'File limit: 10MB'; end if;
  perform pg_advisory_xact_lock(hashtext('bf-chat-files:'||me.id));
  if (select coalesce(sum(octet_length(bytes)),0) from bf_chat_files where owner_id=me.id and created_at>now()-interval '1 day')+octet_length(raw)>104857600 then raise exception 'Daily file upload limit reached'; end if;
  insert into bf_chat_files(owner_id,ch,name,mime,bytes) values(me.id,p_ch,regexp_replace(p_name,'[[:cntrl:]/\\]','_','g'),case when length(p_type)<=120 and p_type~'^[a-zA-Z0-9.+-]+/[a-zA-Z0-9.+-]+$' then p_type else 'application/octet-stream' end,raw) returning * into f;
  return jsonb_build_object('id',f.id,'name',f.name,'type',f.mime,'size',octet_length(f.bytes));
end $$;
create or replace function bf_file_get(p_token text,p_id text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare me bf_users; f bf_chat_files; c jsonb;
begin
  me:=bf_me_row(p_token); select * into f from bf_chat_files where id=p_id; if f.id is null then raise exception 'File not found'; end if;
  select d into c from bf_docs where k='chat' and id=f.ch;
  if f.ch<>'C_all' and (c is null or not coalesce(bf_doc_visible(me,'chat',c),false)) then raise exception 'Chat access denied'; end if;
  if not exists(select 1 from bf_docs where k='msg' and d->'file'->>'id'=f.id and d->>'ch'=f.ch and not coalesce((d->>'rc')::boolean,false) and bf_doc_visible(me,'msg',d)) then raise exception 'File message unavailable'; end if;
  return jsonb_build_object('name',f.name,'type',f.mime,'size',octet_length(f.bytes),'data',encode(f.bytes,'base64'));
end $$;
create or replace function bf_leave_public_summary(p_token text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare who bf_users; result jsonb;
begin
  who:=bf_me_row(p_token);
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'by',d->>'by','days',d->'days','startDate',d->>'startDate','endDate',d->>'endDate','session',d->>'session','status',d->>'status','t',d->'t') order by pending desc,updated_at desc),'[]'::jsonb) into result
  from (select id,d,updated_at,(d->>'status'='submitted') pending from bf_docs where k='leave' and (d->>'status'='submitted' or updated_at>now()-interval '90 days') order by (d->>'status'='submitted') desc,updated_at desc limit 200) visible;
  return result;
end $$;

-- ---------- 商品条码识别（AI 识别配额，与华宝进销存相同：每人每天 30 次、全公司 100 次） ----------
create table if not exists bf_vehicle_ai_requests(id text primary key,user_id text not null references bf_users(id),image_hash text not null,status text not null check(status in ('pending','ready','failed')),result jsonb,created_at timestamptz not null default now(),finished_at timestamptz);
create index if not exists bf_vehicle_ai_user_day on bf_vehicle_ai_requests(user_id,created_at);
alter table bf_vehicle_ai_requests enable row level security;
revoke all on bf_vehicle_ai_requests from public,anon,authenticated;
create or replace function bf_vehicle_ai_identity(p_token text) returns text language plpgsql security definer set search_path=public,extensions as $$
declare u bf_users; begin u:=bf_me_row(p_token); if not bf_perm(u,'vehicle','add') then raise exception 'Barcode recognition permission denied'; end if; return u.id; end $$;
create or replace function bf_vehicle_ai_reserve(p_token text,p_hash text,p_id text,p_force boolean default false) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare who text; r bf_vehicle_ai_requests;
begin
  who:=bf_vehicle_ai_identity(p_token);
  if p_hash !~ '^[a-f0-9]{64}$' or p_id !~ '^[A-Za-z0-9_-]{10,80}$' then raise exception 'Invalid recognition request'; end if;
  perform pg_advisory_xact_lock(hashtext('bf_vehicle_ai_budget'));
  select * into r from bf_vehicle_ai_requests where id=p_id;
  if found then if r.user_id<>who or r.image_hash<>p_hash then raise exception 'Recognition request conflict'; end if; if r.status='ready' then return jsonb_build_object('cached',true,'result',r.result,'userId',who); end if; return jsonb_build_object('busy',true); end if;
  if not p_force then select * into r from bf_vehicle_ai_requests where user_id=who and image_hash=p_hash and status='ready' and created_at>now()-interval '1 day' order by created_at desc limit 1; if found then return jsonb_build_object('cached',true,'result',r.result,'userId',who); end if; end if;
  if exists(select 1 from bf_vehicle_ai_requests where user_id=who and status='pending' and created_at>now()-interval '2 minutes') then return jsonb_build_object('busy',true); end if;
  if (select count(*) from bf_vehicle_ai_requests where user_id=who and created_at>=date_trunc('day',now()))>=30 or (select count(*) from bf_vehicle_ai_requests where created_at>=date_trunc('day',now()))>=100 then return jsonb_build_object('limited',true); end if;
  insert into bf_vehicle_ai_requests(id,user_id,image_hash,status) values(p_id,who,p_hash,'pending');
  return jsonb_build_object('userId',who,'requestId',p_id);
end $$;
create or replace function bf_vehicle_ai_finish(p_id text,p_user text,p_result jsonb,p_ok boolean) returns void language plpgsql security definer set search_path=public,extensions as $$
begin
  if p_result is not null and (jsonb_typeof(p_result)<>'object' or octet_length(p_result::text)>20000) then raise exception 'Invalid recognition result'; end if;
  update bf_vehicle_ai_requests set status=case when p_ok then 'ready' else 'failed' end,result=case when p_ok then p_result else null end,finished_at=now() where id=p_id and user_id=p_user and status='pending';
end $$;
create or replace function bf_language_status(p_token text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare u bf_users; r jsonb := '{"enabled":false,"budgetReady":false}'::jsonb;
begin u:=bf_me_row(p_token);
  if to_regclass('public.jxc_language_settings') is not null then execute 'select jsonb_build_object(''enabled'',coalesce(enabled,false),''budgetReady'',coalesce(monthly_budget_usd>0,false)) from jxc_language_settings where id' into r; end if;
  return coalesce(r,'{"enabled":false,"budgetReady":false}'::jsonb); end $$;
revoke all on function bf_vehicle_ai_identity(text),bf_vehicle_ai_reserve(text,text,text,boolean),bf_vehicle_ai_finish(text,text,jsonb,boolean),bf_language_status(text) from public,anon,authenticated;
do $$ begin execute 'grant all on bf_vehicle_ai_requests to service_role'; execute 'grant execute on function bf_vehicle_ai_identity(text),bf_vehicle_ai_reserve(text,text,text,boolean),bf_vehicle_ai_finish(text,text,jsonb,boolean),bf_language_status(text),bf_web_push_identity(text) to service_role'; exception when undefined_object then null; end $$;

-- ---------- 网页（anon）可以调用的函数 ----------
revoke all on function bf_perm(bf_users,text,text), bf_doc_visible(bf_users,text,jsonb), bf_flow_ok(bf_users,text,jsonb,boolean,jsonb) from public, anon, authenticated;
grant execute on function bf_login(text,text,text,text), bf_logout(text), bf_change_pw(text,text,text), bf_update_me(text,text,text), bf_pull(text,bigint), bf_push(text,jsonb),
  bf_admin_user(text,jsonb,text), bf_set_plan(text,text,jsonb), bf_gen_codes(text,int), bf_redeem_code(text,text), bf_positions(), bf_head(text), bf_reset(text,text), bf_staff(), bf_reset_all_pw(text,text),
  bf_register_push(text,text), bf_unregister_push(text,text), bf_register_web_push(text,jsonb), bf_unregister_web_push(text,text), bf_web_push_identity(text),
  bf_file_upload(text,text,text,text,text), bf_file_get(text,text), bf_leave_public_summary(text) to anon, authenticated;

-- ---------- 存储：图片与华宝共用 media（按内容去重）；语音用 Boafo 自己的 bf-voice ----------
do $$ begin
  insert into storage.buckets(id,name,public) values('media','media',true) on conflict (id) do nothing;
  insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('bf-voice','bf-voice',true,2500000,array['audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/aac','audio/x-m4a','audio/wav'])
    on conflict (id) do update set public=true,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
  if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='bf voice upload') then
    create policy "bf voice upload" on storage.objects for insert to anon, authenticated with check (bucket_id='bf-voice' and (storage.foldername(name))[1]='a' and lower(storage.extension(name)) in ('webm','ogg','m4a','mp3','aac','wav'));
  end if;
exception when undefined_table or undefined_column or undefined_function or undefined_object then raise notice 'storage skipped (local test db)';
end $$;

-- ---------- 推送转发：复用华宝进销存已配置好的推送密钥，只把地址换成 Boafo 的 bf-push（部署 bf-push 后生效） ----------
do $$ begin
  if to_regclass('public.jxc_push_config') is not null then
    insert into bf_push_config(id,endpoint,webhook_secret,gateway_anon_key)
      select 1,replace(endpoint,'/jxc-push','/bf-push'),webhook_secret,gateway_anon_key from jxc_push_config where id=1
      on conflict(id) do update set endpoint=excluded.endpoint,webhook_secret=excluded.webhook_secret,gateway_anon_key=excluded.gateway_anon_key;
  end if;
  if to_regclass('public.jxc_web_push_keys') is not null then insert into bf_web_push_keys select * from jxc_web_push_keys on conflict(id) do nothing; end if;
exception when others then raise notice 'push config copy skipped: %', sqlerrm;
end $$;
create or replace function bf_kick_push() returns void language plpgsql security definer set search_path=public,extensions as $$
declare c bf_push_config;
begin
  select * into c from bf_push_config where id=1;
  if c.endpoint is null or c.webhook_secret is null or c.gateway_anon_key is null or c.gateway_anon_key like 'REPLACE_%' then return; end if;
  if not exists(select 1 from bf_push_events where sent_at is null) then return; end if;
  perform net.http_post(url:=c.endpoint,body:='{}'::jsonb,headers:=jsonb_build_object('Content-Type','application/json','x-jxc-push-secret',c.webhook_secret,'Authorization','Bearer '||c.gateway_anon_key,'apikey',c.gateway_anon_key),timeout_milliseconds:=30000);
end $$;
revoke all on function bf_kick_push() from public,anon,authenticated;
create or replace function bf_kick_push_trigger() returns trigger language plpgsql security definer set search_path=public,extensions as $$
begin perform bf_kick_push(); return NEW; exception when others then raise warning 'Push dispatcher unavailable; event retained for retry'; return NEW; end $$;
drop trigger if exists bf_dispatch_push on bf_push_events;
create trigger bf_dispatch_push after insert on bf_push_events for each row execute function bf_kick_push_trigger();
do $$ begin
  if exists(select 1 from pg_extension where extname='pg_cron') and not exists(select 1 from cron.job where jobname='bf-push-retry') then perform cron.schedule('bf-push-retry','* * * * *','select public.bf_kick_push();'); end if;
exception when others then raise notice 'cron skipped';
end $$;

-- ---------- 最后：首次使用自动导入华宝进销存的基础资料；没有华宝数据时创建默认账号 ----------
select bf_import_from_jxc();
select bf_bootstrap();
select bf_seed_base();
select 'Boafo ERP schema ready' as status;
