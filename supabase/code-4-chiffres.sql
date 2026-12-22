-- Cocotte : codes à 4 chiffres protégés contre les essais en série.
-- À coller tel quel dans Supabase > SQL Editor > Run, après schema.sql et coucou.sql
-- (on peut le relancer sans risque ; aucune ferme ni sauvegarde n'est modifiée).
--
-- Avec un code de 4 chiffres, il n'y a que 10 000 possibilités : sans limite, on pourrait toutes les
-- essayer. Ici, 5 erreurs de code de suite bloquent la ferme 15 minutes, puis 30, 1 h, 2 h… (24 h au
-- plus). Le bon code remet le compteur à zéro. Toutes les fonctions qui vérifient un code comptent les
-- erreurs ; aucune ne lève d'exception sur un mauvais code (sinon le compteur serait annulé).

alter table public.farms add column if not exists failed_attempts int not null default 0;
alter table public.farms add column if not exists lock_count int not null default 0;
alter table public.farms add column if not exists locked_until timestamptz;

-- Vérifie le code d'une ferme : 'ok', 'denied' (mauvais code) ou 'locked' (trop d'essais).
create or replace function public.check_farm_secret(p_id uuid, p_secret text)
returns text
language plpgsql security definer set search_path = public, extensions
as $$
declare
  f public.farms;
begin
  select * into f from public.farms where id = p_id for update;
  if not found then return 'denied'; end if;
  if f.locked_until is not null and f.locked_until > now() then return 'locked'; end if;
  if extensions.crypt(coalesce(p_secret, ''), f.secret_hash) = f.secret_hash then
    if f.failed_attempts <> 0 or f.lock_count <> 0 or f.locked_until is not null then
      update public.farms set failed_attempts = 0, lock_count = 0, locked_until = null where id = p_id;
    end if;
    return 'ok';
  end if;
  if f.failed_attempts + 1 >= 5 then
    update public.farms set
      failed_attempts = 0,
      lock_count = f.lock_count + 1,
      locked_until = now() + least(interval '15 minutes' * power(2, least(f.lock_count, 10)), interval '24 hours')
    where id = p_id;
    return 'locked';
  end if;
  update public.farms set failed_attempts = f.failed_attempts + 1 where id = p_id;
  return 'denied';
end;
$$;
revoke all on function public.check_farm_secret(uuid, text) from public, anon, authenticated;

-- Connexion : renvoie {status: 'ok', name, save} ou {status: 'unknown' | 'denied' | 'locked'}.
create or replace function public.login_farm(p_name text, p_secret text)
returns json
language plpgsql security definer set search_path = public, extensions
as $$
declare
  f public.farms;
  r text;
begin
  select * into f from public.farms where lower(name) = lower(trim(p_name));
  if not found then return json_build_object('status', 'unknown'); end if;
  r := public.check_farm_secret(f.id, p_secret);
  if r <> 'ok' then return json_build_object('status', r); end if;
  return json_build_object('status', 'ok', 'name', f.name, 'save', f.save);
end;
$$;

-- L'ancienne connexion ne peut pas compter les erreurs (elle lève une exception) : elle est fermée.
-- Les anciennes versions du jeu affichent alors « pas de connexion », sans rien effacer, et se mettent
-- à jour au rechargement suivant.
create or replace function public.restore_farm(p_name text, p_secret text)
returns text
language plpgsql security definer set search_path = public, extensions
as $$
begin
  raise exception 'update';
end;
$$;

-- Envoi de la ferme : même chose qu'avant, avec le code compté. Renvoie aussi 'locked'.
create or replace function public.push_farm(
  p_name text, p_secret text,
  p_level int, p_xp bigint, p_hens int, p_laying real, p_wellbeing real,
  p_money bigint, p_day int, p_save text
)
returns text
language plpgsql security definer set search_path = public, extensions
as $$
declare
  f public.farms;
  r text;
begin
  select * into f from public.farms where lower(name) = lower(trim(p_name));
  if not found then return 'unknown'; end if;
  r := public.check_farm_secret(f.id, p_secret);
  if r <> 'ok' then return r; end if;
  if now() - f.updated_at < interval '20 seconds' then return 'wait'; end if;
  if p_level < 1 or p_level > 500 or p_xp < 0 or p_hens < 0 or p_hens > 20000
     or p_laying < 0 or p_laying > 1.5 or p_wellbeing < 0 or p_wellbeing > 100
     or p_money < -1000000000 or p_money > 1000000000000 or p_day < 1
     or p_save is null or length(p_save) > 6000000 then
    return 'invalid';
  end if;
  update public.farms set
    level = p_level, xp = p_xp, hens = p_hens, laying_rate = p_laying, wellbeing = p_wellbeing,
    money = p_money, game_day = p_day, save = p_save, updated_at = now()
  where id = f.id;
  return 'ok';
end;
$$;

-- Coucou : l'expéditeur prouve qui il est avec son code (compté).
create or replace function public.send_greeting(p_from text, p_secret text, p_to text)
returns text
language plpgsql security definer set search_path = public, extensions
as $$
declare
  me uuid;
  them uuid;
  r text;
begin
  select f.id into me from public.farms f where lower(f.name) = lower(trim(p_from));
  if not found then return 'unknown'; end if;
  r := public.check_farm_secret(me, p_secret);
  if r <> 'ok' then return 'denied'; end if;
  select f.id into them from public.farms f where lower(f.name) = lower(trim(p_to));
  if not found then return 'unknown'; end if;
  if them = me then return 'self'; end if;
  if exists (
    select 1 from public.greetings g
    where g.from_farm = me and g.to_farm = them and g.created_at > now() - interval '1 hour'
  ) then
    return 'wait';
  end if;
  if (select count(*) from public.greetings g where g.from_farm = me and g.created_at > now() - interval '1 day') >= 100 then
    return 'wait';
  end if;
  delete from public.greetings g where g.created_at < now() - interval '30 days';
  insert into public.greetings (to_farm, from_farm) values (them, me);
  return 'ok';
end;
$$;

-- Coucous reçus : rien si le code est mauvais (l'erreur est comptée, sans exception).
create or replace function public.read_greetings(p_name text, p_secret text)
returns table (from_name text, sent_at timestamptz)
language plpgsql security definer set search_path = public, extensions
as $$
declare
  me uuid;
begin
  select f.id into me from public.farms f where lower(f.name) = lower(trim(p_name));
  if not found or public.check_farm_secret(me, p_secret) <> 'ok' then
    return;
  end if;
  return query
    with fresh as (
      update public.greetings g set seen = true
      where g.to_farm = me and not g.seen
      returning g.from_farm, g.created_at
    )
    select sender.name, fresh.created_at
    from fresh join public.farms sender on sender.id = fresh.from_farm
    order by fresh.created_at desc
    limit 50;
end;
$$;

revoke all on function public.login_farm(text, text) from public;
grant execute on function public.login_farm(text, text) to anon, authenticated;
grant execute on function public.restore_farm(text, text), public.push_farm(text, text, int, bigint, int, real, real, bigint, int, text),
  public.send_greeting(text, text, text), public.read_greetings(text, text) to anon, authenticated;
