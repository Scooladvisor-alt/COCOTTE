-- Cocotte : la carte des fermes, vues depuis le ciel.
-- À coller tel quel dans Supabase > SQL Editor > Run, après schema.sql, coucou.sql et code-4-chiffres.sql
-- (on peut le relancer sans risque ; aucune sauvegarde ni aucun code n'est modifié).
--
-- Chaque ferme garde son endroit dans sa sauvegarde. Le relire dans toutes les sauvegardes à chaque visite
-- du ciel serait bien trop lourd : la base en garde une petite copie à part (position et blason), refaite
-- toute seule à chaque envoi de la ferme. Les joueurs peuvent être des enfants : la position de la carte
-- est arrondie à 0,05 degré, soit environ 5 km.

alter table public.farms add column if not exists map_lat double precision;
alter table public.farms add column if not exists map_lon double precision;
alter table public.farms add column if not exists map_logo text;

-- L'endroit et le blason écrits dans une sauvegarde ; rien si elle n'en a pas ou si elle est illisible.
create or replace function public.farm_spot(p_save text, out s_lat double precision, out s_lon double precision, out s_logo text)
language plpgsql immutable set search_path = public
as $$
declare
  j json;
  p json;
  a numeric;
  o numeric;
begin
  j := p_save::json;
  s_logo := substring(j ->> 'logo' from '^[a-z]{1,16}$');
  p := j -> 'place';
  if json_typeof(p -> 'lat') = 'number' and json_typeof(p -> 'lon') = 'number' then
    a := (p ->> 'lat')::numeric;
    o := (p ->> 'lon')::numeric;
    if abs(a) <= 75 and abs(o) <= 180 then
      s_lat := round(a * 20) / 20;
      s_lon := round(o * 20) / 20;
    end if;
  end if;
exception when others then
  s_lat := null;
  s_lon := null;
  s_logo := null;
end;
$$;

-- À chaque envoi d'une ferme, sa petite copie suit.
create or replace function public.farm_spot_sync()
returns trigger
language plpgsql set search_path = public
as $$
begin
  select s.s_lat, s.s_lon, s.s_logo into new.map_lat, new.map_lon, new.map_logo from public.farm_spot(new.save) s;
  return new;
end;
$$;

drop trigger if exists farm_spot_sync on public.farms;
create trigger farm_spot_sync before insert or update of save on public.farms
  for each row execute function public.farm_spot_sync();

-- Les fermes déjà en ligne : on remplit leur copie une fois.
update public.farms f set (map_lat, map_lon, map_logo) = (select s.s_lat, s.s_lon, s.s_logo from public.farm_spot(f.save) s)
where f.save is not null;

-- La carte : les fermes qui ont choisi leur endroit, les plus avancées d'abord. Ni sauvegarde, ni code.
create or replace function public.get_farm_map()
returns table (name text, level int, hens int, logo text, lat double precision, lon double precision)
language sql stable security definer set search_path = public
as $$
  select f.name, f.level, f.hens, f.map_logo, f.map_lat, f.map_lon
  from public.farms f
  where f.map_lat is not null and f.map_lon is not null
  order by f.level desc, f.xp desc
  limit 1000;
$$;

-- Le jeu n'appelle que la carte ; le reste est interne à la base.
revoke all on function public.farm_spot(text), public.farm_spot_sync() from public, anon, authenticated;
revoke all on function public.get_farm_map() from public;
grant execute on function public.get_farm_map() to anon, authenticated;
