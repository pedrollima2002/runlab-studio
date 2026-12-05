-- This read-only query can be run before and after activation in the target SQL Editor.
with tables as (
  select c.relname as tabela,
         c.relrowsecurity as rls_ativo,
         has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER') as acesso_anon,
         has_table_privilege('authenticated', c.oid, 'SELECT')
           and has_table_privilege('authenticated', c.oid, 'INSERT')
           and has_table_privilege('authenticated', c.oid, 'UPDATE')
           and has_table_privilege('authenticated', c.oid, 'DELETE') as acesso_autenticado_basico
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname in ('profiles', 'activities', 'visual_models')
), policies as (
  select tablename, policyname, roles, permissive, cmd, qual, with_check
  from pg_policies
  where schemaname = 'public'
    and tablename in ('profiles', 'activities', 'visual_models')
)
select jsonb_build_object(
  'auth_users', to_regclass('auth.users'),
  'profiles', to_regclass('public.profiles'),
  'activities', to_regclass('public.activities'),
  'visual_models', to_regclass('public.visual_models'),
  'metrics_validator', to_regprocedure('public.runlab_valid_metrics(text,jsonb)'),
  'model_validator', to_regprocedure('public.runlab_valid_model(jsonb)'),
  'model_revision', to_regprocedure('public.runlab_model_revision()'),
  'account_deletion', to_regprocedure('public.delete_own_runlab_account()')
) as objetos,
coalesce((select jsonb_agg(to_jsonb(t) order by tabela) from tables t), '[]'::jsonb) as tabelas,
coalesce((select jsonb_agg(to_jsonb(p) order by tablename, policyname) from policies p), '[]'::jsonb) as politicas;
