-- Local rehearsal for 0026_company_notes.sql. Never run on production: it
-- creates test users and notes.
--   scripts/test_migrations_local.sh supabase/local/tests/0026_company_notes_test.sql \
--                                    supabase/migrations/0026_company_notes.sql

create or replace function pg_temp.expect(label text, ok boolean) returns void
language plpgsql as $$
begin
  if ok is not true then raise exception 'TEST FAILED: %', label; end if;
  raise notice 'TEST ok   %', label;
end $$;

insert into public.offices (id, code, name) values
  ('00000000-0000-0000-0000-00000000000a', 'TSTA', 'Test Office A'),
  ('00000000-0000-0000-0000-00000000000b', 'TSTB', 'Test Office B');

insert into auth.users (id, email, invited_at) values
  ('10000000-0000-0000-0000-000000000001', 'broker.a@test.local', now()),
  ('10000000-0000-0000-0000-000000000002', 'broker.b@test.local', now());
update public.profiles set office_id = '00000000-0000-0000-0000-00000000000a'
  where id = '10000000-0000-0000-0000-000000000001';
update public.profiles set office_id = '00000000-0000-0000-0000-00000000000b'
  where id = '10000000-0000-0000-0000-000000000002';

insert into public.company_notes (company_key, company_name, body, author_id, author_name, author_office_id) values
  ('northgatehousingpartners', 'Northgate Housing Partners', 'first note',
   '10000000-0000-0000-0000-000000000001', 'Broker A', '00000000-0000-0000-0000-00000000000a');

create or replace function pg_temp.as_user(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end $$;

do $$
declare n int;
begin
  perform pg_temp.as_user('10000000-0000-0000-0000-000000000002');
  set local role authenticated;
  select count(*) into n from public.company_notes;
  reset role;
  perform pg_temp.expect('a user in another office can read the note', n = 1);
end $$;

do $$
declare n int;
begin
  set local role anon;
  select count(*) into n from public.company_notes;
  reset role;
  perform pg_temp.expect('a signed-out visitor sees nothing', n = 0);
end $$;

do $$
declare blocked boolean := false;
begin
  perform pg_temp.as_user('10000000-0000-0000-0000-000000000001');
  set local role authenticated;
  begin
    insert into public.company_notes (company_key, company_name, body) values ('abc', 'ABC', 'direct');
  exception when insufficient_privilege then blocked := true;
  end;
  reset role;
  perform pg_temp.expect('a signed-in client cannot insert directly', blocked);
end $$;

do $$
declare changed int; removed int;
begin
  perform pg_temp.as_user('10000000-0000-0000-0000-000000000001');
  set local role authenticated;
  update public.company_notes set author_name = 'Someone Else', created_at = now() - interval '1 year';
  get diagnostics changed = row_count;
  delete from public.company_notes;
  get diagnostics removed = row_count;
  reset role;
  perform pg_temp.expect('a signed-in client cannot change author or date, even on their own note', changed = 0);
  perform pg_temp.expect('a signed-in client cannot delete directly', removed = 0);
end $$;

do $$
declare rejected boolean := false;
begin
  begin
    insert into public.company_notes (company_key, company_name, body) values ('abc', 'ABC', repeat('x', 1001));
  exception when check_violation then rejected := true;
  end;
  perform pg_temp.expect('a 1,001-character note is rejected', rejected);
  rejected := false;
  begin
    insert into public.company_notes (company_key, company_name, body) values ('abc', 'ABC', '');
  exception when check_violation then rejected := true;
  end;
  perform pg_temp.expect('an empty note is rejected', rejected);
end $$;

-- Deleting the author keeps the note (name snapshot survives).
delete from auth.users where id = '10000000-0000-0000-0000-000000000001';
select pg_temp.expect('a note outlives its author, keeping the name',
  (select author_name = 'Broker A' and author_id is null from public.company_notes where body = 'first note'));
