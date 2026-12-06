\set ON_ERROR_STOP on
begin;

insert into auth.users(id) values ('a0000000-0000-4000-8000-000000000001'), ('b0000000-0000-4000-8000-000000000002');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
insert into public.profiles(display_name) values ('Pessoa A');
insert into public.activities(id,sport,title,duration_seconds,source,metrics) values
('10000000-0000-4000-8000-000000000001','running','Corrida A',1500,'fit','{"distanceMeters":5000,"paceSecondsPerKm":300,"timeBasis":"timer"}'),
('10000000-0000-4000-8000-000000000002','strength','Treino A',null,'manual','{"exercises":[{"name":"Supino","primary":"chest","secondary":["triceps"],"unit":"kg","sets":[{"reps":"12","load":"24,5"}]}]}');
insert into public.visual_models(id,name,style) values ('modelo-a','Visual de A','{
  "appearance":{"template":"Minimal","accentColor":"orange","textColor":"light","mode":"full","layout":"centered","visibility":{"distance":true,"duration":true,"pace":true,"heartRate":false,"elevation":false}},
  "route":{"color":"#123456","thickness":4,"scale":1,"offsetX":0,"offsetY":0,"visible":true,"showMarkers":true},
  "character":null,"photo":{"zoom":1,"focalX":0.5,"focalY":0.5,"darkness":0.1,"gradient":0.2},"format":"feed"
}');

do $$
begin
  update public.profiles set display_name = 'Pessoa A revisada';
  if not found then raise exception 'A não conseguiu editar o próprio perfil'; end if;
  update public.activities set title = 'Corrida A revisada' where id = '10000000-0000-4000-8000-000000000001';
  if not found then raise exception 'A não conseguiu editar sua própria atividade'; end if;
  if (select count(*) from public.activities) <> 2 then raise exception 'A não consegue ler os próprios registros'; end if;
  if not exists (select 1 from public.visual_models where id = 'modelo-a') then raise exception 'A não vê o próprio modelo'; end if;
  update public.visual_models set name = 'Atualizado' where id = 'modelo-a' and revision = 1;
  if not found or not exists (select 1 from public.visual_models where revision = 2) then raise exception 'revisão não avançou'; end if;
  update public.visual_models set name = 'Antigo' where id = 'modelo-a' and revision = 1;
  if found then raise exception 'revisão obsoleta alterou o modelo'; end if;
  begin
    update public.visual_models set style = jsonb_set(style, '{appearance,gps}', '[1,2]') where id = 'modelo-a';
    raise exception 'o banco aceitou dados de atividade em um modelo';
  exception when check_violation then null;
  end;
  begin
    insert into public.activities(id,sport,title,duration_seconds,source,metrics)
    values ('90000000-0000-4000-8000-000000000001','cycling','GPS indevido',1,'tcx','{"distanceMeters":10,"speedKmh":36,"gps":[0,0]}');
    raise exception 'o banco aceitou coordenadas';
  exception when check_violation then null;
  end;
  begin
    insert into public.activities(id,sport,title,source,metrics)
    values ('90000000-0000-4000-8000-000000000002','running','Sem tempo','manual','{"distanceMeters":1000,"paceSecondsPerKm":300}');
    raise exception 'o banco aceitou corrida sem duração';
  exception when check_violation then null;
  end;
end
$$;

select set_config('request.jwt.claim.sub', 'b0000000-0000-4000-8000-000000000002', true);
select set_config('request.jwt.claims', '{"sub":"b0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
do $$
begin
  if exists (select 1 from public.activities) or exists (select 1 from public.visual_models)
    or exists (select 1 from public.profiles) then raise exception 'B consegue consultar dados de A'; end if;
  update public.activities set title = 'B' where id = '10000000-0000-4000-8000-000000000001';
  if found then raise exception 'B editou atividade de A'; end if;
  delete from public.activities where id = '10000000-0000-4000-8000-000000000001';
  if found then raise exception 'B excluiu atividade de A'; end if;
  update public.profiles set display_name = 'B' where owner_id = 'a0000000-0000-4000-8000-000000000001';
  if found then raise exception 'B editou perfil de A'; end if;
  delete from public.profiles where owner_id = 'a0000000-0000-4000-8000-000000000001';
  if found then raise exception 'B excluiu perfil de A'; end if;
  update public.visual_models set name = 'B' where id = 'modelo-a';
  if found then raise exception 'B editou modelo de A'; end if;
  delete from public.visual_models where id = 'modelo-a';
  if found then raise exception 'B excluiu modelo de A'; end if;
  begin
    insert into public.activities(owner_id,id,sport,title,duration_seconds,source,metrics)
    values ('a0000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','cycling','Pedal',3600,'tcx','{"distanceMeters":30000,"speedKmh":30}');
    raise exception 'B criou atividade em nome de A';
  exception when insufficient_privilege then null;
  end;
  insert into public.activities(id,sport,title,duration_seconds,source,metrics)
  values ('20000000-0000-4000-8000-000000000001','cycling','Pedal',3600,'tcx','{"distanceMeters":30000,"speedKmh":30}');
  delete from public.activities where id = '20000000-0000-4000-8000-000000000001';
  if not found then raise exception 'B não conseguiu excluir atividade própria'; end if;
  perform public.delete_own_runlab_account();
end
$$;
reset role;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
do $$
begin
  begin
    perform 1 from public.activities;
    raise exception 'anon consultou o histórico';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.visual_models;
    raise exception 'anon consultou os modelos';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.delete_own_runlab_account();
    raise exception 'anon chamou a exclusão de conta';
  exception when insufficient_privilege then null;
  end;
end
$$;
reset role;
select set_config('request.jwt.claim.sub', 'a0000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  saved_style jsonb;
begin
  if (select count(*) from public.activities) <> 2
    or (select count(*) from public.visual_models) <> 1 then raise exception 'os dados de A foram alterados por B'; end if;
  delete from public.activities where id = '10000000-0000-4000-8000-000000000002';
  if not found then raise exception 'A não conseguiu excluir sua própria atividade'; end if;
  delete from public.visual_models where id = 'modelo-a' returning style into saved_style;
  if not found then raise exception 'A não conseguiu excluir seu próprio modelo'; end if;
  insert into public.visual_models(id,name,style) values ('cascade-a', 'Modelo que deve desaparecer', saved_style);
  perform public.delete_own_runlab_account();
end
$$;
reset role;
do $$
begin
  if exists (select 1 from auth.users where id in ('a0000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000002'))
    or exists (select 1 from public.activities where owner_id = 'a0000000-0000-4000-8000-000000000001')
    or exists (select 1 from public.visual_models where owner_id = 'a0000000-0000-4000-8000-000000000001')
    or exists (select 1 from public.profiles where owner_id = 'a0000000-0000-4000-8000-000000000001')
  then raise exception 'a exclusão de conta não removeu todos os dados'; end if;
end
$$;

rollback;
\echo 'RLS, validação, revisão e exclusão: aprovados.'
