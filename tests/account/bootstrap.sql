-- Roles and auth.uid() used by PostgREST and by the app migration.
-- GoTrue owns creation of auth.users and its session tables in this stack.
create schema auth;
create role anon nologin;
create role authenticated nologin;
create role authenticator login noinherit;
grant anon, authenticated to authenticator;

create function auth.uid()
returns uuid language sql stable set search_path = ''
as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'sub')::uuid
$$;
grant usage on schema auth to anon, authenticated;
