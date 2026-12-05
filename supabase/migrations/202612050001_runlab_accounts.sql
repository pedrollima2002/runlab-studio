begin;

-- Only normalized activity fields belong in a history row. GPS, files and photos stay on-device.
create function public.runlab_valid_metrics(sport text, metrics jsonb)
returns boolean
language plpgsql immutable strict
set search_path = ''
as $$
declare
  exercise jsonb;
  training_set jsonb;
  field text;
  groups text[] := array['chest','back','shoulders','biceps','triceps','abs','quads','hamstrings','glutes','calves'];
begin
  if jsonb_typeof(metrics) <> 'object' then return false; end if;
  if sport = 'strength' then
    if metrics - 'exercises' <> '{}'::jsonb or jsonb_typeof(metrics->'exercises') is distinct from 'array' then return false; end if;
    if jsonb_array_length(metrics->'exercises') not between 1 and 30 then return false; end if;
    for exercise in select value from jsonb_array_elements(metrics->'exercises') loop
      if jsonb_typeof(exercise) <> 'object'
        or exercise - array['name','primary','secondary','sets','unit'] <> '{}'::jsonb
        or jsonb_typeof(exercise->'name') is distinct from 'string'
        or char_length(btrim(exercise->>'name')) not between 1 and 80
        or not coalesce(exercise->>'primary' = any(groups), false)
        or not coalesce(exercise->>'unit' in ('kg','lb'), false)
        or jsonb_typeof(exercise->'sets') is distinct from 'array'
        or jsonb_typeof(exercise->'secondary') is distinct from 'array'
      then return false; end if;
      if jsonb_array_length(exercise->'sets') not between 1 and 20
        or jsonb_array_length(exercise->'secondary') > 9
        or exists (select 1 from jsonb_array_elements_text(exercise->'secondary') as g(value)
          where g.value is null or not (g.value = any(groups)) or g.value = exercise->>'primary')
        or (select count(distinct value) from jsonb_array_elements_text(exercise->'secondary')) <> jsonb_array_length(exercise->'secondary')
      then return false; end if;
      for training_set in select value from jsonb_array_elements(exercise->'sets') loop
        if jsonb_typeof(training_set) <> 'object' or training_set - array['reps','load'] <> '{}'::jsonb
          or jsonb_typeof(training_set->'reps') is distinct from 'string'
          or jsonb_typeof(training_set->'load') is distinct from 'string'
          or coalesce(training_set->>'reps','') !~ '^[0-9]{1,4}$'
          or coalesce(training_set->>'reps','') ~ '^0+$'
          or coalesce(training_set->>'load','') !~ '^([0-9]{1,5}([.,][0-9]{1,3})?)?$'
        then return false; end if;
      end loop;
    end loop;
    return true;
  end if;
  if sport not in ('running','cycling') then return false; end if;
  if metrics - array['distanceMeters','heartRate','maximumHeartRate','elevation','descent','elapsedSeconds','timerSeconds','movingSeconds','timeBasis']
    - (case when sport = 'running' then array['paceSecondsPerKm','shots'] else array['speedKmh','maximumSpeedKmh','cadence','power'] end)
    <> '{}'::jsonb then return false; end if;
  if jsonb_typeof(metrics->'distanceMeters') is distinct from 'number'
    or jsonb_typeof(metrics->(case when sport = 'running' then 'paceSecondsPerKm' else 'speedKmh' end)) is distinct from 'number'
  then return false; end if;
  for field in select jsonb_object_keys(metrics - 'timeBasis') loop
    if jsonb_typeof(metrics->field) not in ('number','null') then return false; end if;
    if jsonb_typeof(metrics->field) = 'number' and (metrics->>field)::numeric not between 0 and 1000000000
    then return false; end if;
  end loop;
  if (metrics->>'distanceMeters')::numeric <= 0
    or (metrics->>(case when sport = 'running' then 'paceSecondsPerKm' else 'speedKmh' end))::numeric <= 0
    or coalesce((metrics->>'heartRate')::numeric, 1) not between 1 and 250
    or coalesce((metrics->>'maximumHeartRate')::numeric, 1) not between 1 and 250
    or coalesce((metrics->>'cadence')::numeric, 0) > 250
    or coalesce((metrics->>'power')::numeric, 0) > 3000
    or coalesce((metrics->>'maximumSpeedKmh')::numeric, 0) > 144
    or coalesce((metrics->>'shots')::numeric, 1) < 1
    or mod(coalesce((metrics->>'shots')::numeric, 1), 1) <> 0
    or (metrics ? 'timeBasis' and not coalesce(metrics->>'timeBasis' in ('timer','elapsed'), false))
  then return false; end if;
  return true;
end
$$;

create table public.profiles (
  owner_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  display_name text not null default '' check (char_length(display_name) <= 64),
  preferred_sport text not null default 'running' check (preferred_sport in ('running','cycling','strength'))
);

create table public.activities (
  owner_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  id uuid not null,
  sport text not null check (sport in ('running','cycling','strength')),
  title text not null check (char_length(btrim(title)) between 1 and 80),
  activity_date date check (activity_date between date '0001-01-01' and date '9999-12-31'),
  duration_seconds double precision,
  source text not null check (source in ('manual','fit','tcx')),
  notes text check (char_length(notes) <= 500),
  metrics jsonb not null check (octet_length(metrics::text) <= 96000 and public.runlab_valid_metrics(sport, metrics)),
  created_at timestamptz not null default now(),
  primary key (owner_id, id),
  check ((duration_seconds is not null and duration_seconds > 0 and duration_seconds <= 100000000) or (duration_seconds is null and sport = 'strength')),
  check (sport <> 'strength' or source = 'manual')
);
create index activities_by_date on public.activities (owner_id, activity_date desc nulls last, id);
create index activities_by_sport_date on public.activities (owner_id, sport, activity_date desc nulls last, id);

create function public.runlab_valid_model(style jsonb)
returns boolean
language plpgsql immutable strict
set search_path = ''
as $$
declare
  appearance jsonb := style->'appearance';
  route jsonb := style->'route';
  character jsonb := style->'character';
  photo jsonb := style->'photo';
  visibility jsonb := appearance->'visibility';
  shots jsonb := appearance->'shots';
  key text;
begin
  if jsonb_typeof(style) <> 'object' or style - array['appearance','route','character','photo','format'] <> '{}'::jsonb
    or not coalesce(style->>'format' in ('story','feed','transparent'), false)
    or jsonb_typeof(appearance) is distinct from 'object'
    or appearance - array['template','accentColor','textColor','mode','layout','visibility','preset','shots','muscleMap'] <> '{}'::jsonb
    or not coalesce(appearance->>'template' in ('Minimal','Performance','Clean'), false)
    or not coalesce(appearance->>'accentColor' in ('orange','sky','green','pink'), false)
    or not coalesce(case when appearance->>'template' = 'Clean'
      then appearance->>'textColor' in ('dark','espresso') else appearance->>'textColor' in ('light','warm') end, false)
    or not coalesce(appearance->>'mode' in ('transparent','full'), false)
    or not coalesce(appearance->>'layout' in ('centered','left','featured'), false)
    or (appearance ? 'preset' and not coalesce(appearance->>'preset' in ('classic','performance','route','minimal','complete','intervals'), false))
    or (appearance ? 'muscleMap' and jsonb_typeof(appearance->'muscleMap') <> 'boolean')
    or jsonb_typeof(visibility) is distinct from 'object'
    or visibility - array['distance','duration','pace','heartRate','elevation','speed','exercises','sets'] <> '{}'::jsonb
    or not (visibility ?& array['distance','duration','pace','heartRate','elevation'])
    or jsonb_typeof(route) is distinct from 'object'
    or route - array['color','thickness','scale','offsetX','offsetY','visible','showMarkers'] <> '{}'::jsonb
    or not coalesce(route->>'color' ~ '^#[a-fA-F0-9]{6}$', false)
    or jsonb_typeof(route->'visible') is distinct from 'boolean'
    or jsonb_typeof(route->'showMarkers') is distinct from 'boolean'
    or jsonb_typeof(photo) is distinct from 'object'
    or photo - array['zoom','focalX','focalY','darkness','gradient'] <> '{}'::jsonb
    or jsonb_typeof(character) is null or jsonb_typeof(character) not in ('null','object')
  then return false; end if;

  if shots is not null and (jsonb_typeof(shots) <> 'object'
    or shots - array['detail','distances','summary','background'] <> '{}'::jsonb
    or jsonb_typeof(shots->'detail') is distinct from 'boolean'
    or jsonb_typeof(shots->'distances') is distinct from 'boolean'
    or jsonb_typeof(shots->'summary') is distinct from 'boolean'
    or not coalesce(shots->>'background' in ('template','ink','paper'), false))
  then return false; end if;

  for key in select jsonb_object_keys(visibility) loop
    if jsonb_typeof(visibility->key) <> 'boolean' then return false; end if;
  end loop;
  foreach key in array array['thickness','scale','offsetX','offsetY'] loop
    if jsonb_typeof(route->key) is distinct from 'number' then return false; end if;
  end loop;
  foreach key in array array['zoom','focalX','focalY','darkness','gradient'] loop
    if jsonb_typeof(photo->key) is distinct from 'number' then return false; end if;
  end loop;
  if (route->>'thickness')::numeric not between 1 and 12 or (route->>'scale')::numeric not between 0.5 and 1.6
    or (route->>'offsetX')::numeric not between -80 and 80 or (route->>'offsetY')::numeric not between -80 and 80
    or (photo->>'zoom')::numeric not between 1 and 3
    or (photo->>'focalX')::numeric not between 0 and 1 or (photo->>'focalY')::numeric not between 0 and 1
    or (photo->>'darkness')::numeric not between 0 and 0.65 or (photo->>'gradient')::numeric not between 0 and 0.8
  then return false; end if;
  if jsonb_typeof(character) = 'object' then
    if character - array['kind','color','size','x','y','speed','visible'] <> '{}'::jsonb
      or not coalesce(character->>'kind' in ('run','bike','lift'), false)
      or not coalesce(character->>'color' ~ '^#[a-fA-F0-9]{6}$', false)
      or jsonb_typeof(character->'visible') is distinct from 'boolean'
    then return false; end if;
    foreach key in array array['size','x','y','speed'] loop
      if jsonb_typeof(character->key) is distinct from 'number' then return false; end if;
    end loop;
    if (character->>'size')::numeric not between 72 and 240
      or (character->>'x')::numeric not between 0 and 1 or (character->>'y')::numeric not between 0 and 1
      or (character->>'speed')::numeric not between 0.6 and 1.6 then return false; end if;
  end if;
  return true;
end
$$;

-- Style documents are sanitized by the same allowlist as the local model library.
create table public.visual_models (
  owner_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  id text not null check (id ~ '^[a-zA-Z0-9-]{1,64}$'),
  name text not null check (char_length(btrim(name)) between 1 and 48),
  style jsonb not null check (octet_length(style::text) <= 6000 and public.runlab_valid_model(style)),
  revision integer not null default 1,
  primary key (owner_id, id)
);
create unique index visual_model_name_per_owner on public.visual_models (owner_id, lower(btrim(name)));

create function public.runlab_model_revision()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.owner_id is distinct from auth.uid() then raise insufficient_privilege; end if;
    perform pg_advisory_xact_lock(hashtextextended(new.owner_id::text, 0));
    if (select count(*) from public.visual_models where owner_id = new.owner_id) >= 30 then
      raise check_violation using message = 'Limite de 30 modelos na conta';
    end if;
    new.revision := 1;
  else
    new.revision := old.revision + 1;
  end if;
  return new;
end
$$;
create trigger bump_model_revision before insert or update on public.visual_models
for each row execute function public.runlab_model_revision();

alter table public.profiles enable row level security;
alter table public.activities enable row level security;
alter table public.visual_models enable row level security;

create policy profiles_owner on public.profiles for all to authenticated
using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy activities_owner on public.activities for all to authenticated
using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy visual_models_owner on public.visual_models for all to authenticated
using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

revoke all on public.profiles, public.activities, public.visual_models from public, anon, authenticated;
grant select, insert, update, delete on public.profiles, public.activities, public.visual_models to authenticated;
revoke execute on function public.runlab_valid_metrics(text,jsonb), public.runlab_valid_model(jsonb), public.runlab_model_revision() from public, anon;
grant execute on function public.runlab_valid_metrics(text,jsonb), public.runlab_valid_model(jsonb) to authenticated;

create function public.delete_own_runlab_account()
returns void
language plpgsql security definer
set search_path = ''
as $$
declare account_id uuid := auth.uid();
begin
  if account_id is null then raise insufficient_privilege using message = 'Sessão necessária'; end if;
  delete from auth.users where id = account_id;
end
$$;
revoke all on function public.delete_own_runlab_account() from public, anon;
grant execute on function public.delete_own_runlab_account() to authenticated;

commit;
