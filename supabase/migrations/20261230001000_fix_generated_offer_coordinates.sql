-- Production lat/lng are generated from geom; do not insert explicit generated values.
create or replace function public.admin_register_business_for_offers(
  p_name text,p_category text,p_description text,p_address text,p_website text,p_phone text,p_email text,
  p_lat double precision,p_lng double precision,p_authorisation text
) returns uuid language plpgsql security definer set search_path=public as $$
declare v_uid uuid:=auth.uid(); v_id uuid; v_geom geometry(Point,4326);
begin
  if v_uid is null or public.current_user_role() is distinct from 'super_admin' then raise exception 'super admin required'; end if;
  if length(trim(coalesce(p_authorisation,''))) not between 10 and 500 then raise exception 'record an authorisation reference (10–500 characters)'; end if;
  if length(trim(coalesce(p_name,''))) not between 2 and 150 or length(trim(coalesce(p_category,''))) not between 2 and 80 or length(trim(coalesce(p_address,''))) not between 5 and 250 then raise exception 'valid business name, category and public address required'; end if;
  if length(coalesce(p_description,''))>1200 or length(coalesce(p_website,''))>250 or length(coalesce(p_phone,''))>50 or length(coalesce(p_email,''))>250 then raise exception 'business details exceed length limits'; end if;
  if nullif(trim(coalesce(p_website,'')),'') is not null and trim(p_website) !~* '^https?://[^[:space:]]+$' then raise exception 'use a public HTTP(S) website address'; end if;
  if nullif(trim(coalesce(p_email,'')),'') is not null and trim(p_email) !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'valid public business email required'; end if;
  if p_lat is null or p_lng is null or p_lat not between 51.490 and 51.565 or p_lng not between -0.030 and 0.100 then raise exception 'valid Newham coordinates required'; end if;
  v_geom:=st_setsrid(st_makepoint(p_lng,p_lat),4326);
  if not exists(select 1 from public.boundaries where name='Newham' and st_covers(geom,v_geom)) then raise exception 'business location must be inside Newham'; end if;
  perform pg_advisory_xact_lock(hashtextextended(lower(trim(p_name)),0));
  if exists(select 1 from public.businesses where lower(trim(name))=lower(trim(p_name)) and verification_status <> 'rejected') then raise exception 'a matching business already exists; search the directory or approved list first'; end if;
  insert into public.businesses(name,category,description,address,website,phone,email,geom,verification_status,source,verified_at,verified_via,created_at,updated_at)
    values(trim(p_name),trim(p_category),nullif(trim(coalesce(p_description,'')),''),trim(p_address),nullif(trim(coalesce(p_website,'')),''),nullif(trim(coalesce(p_phone,'')),''),nullif(trim(coalesce(p_email,'')),''),v_geom,'verified','admin_registration',now(),'admin_authorised_offer',now(),now()) returning id into v_id;
  insert into public.verification_events(business_id,method,outcome) values(v_id,'admin_authorised_offer','approved');
  insert into public.admin_audit_log(admin_id,action,target_type,target_id,metadata) values(v_uid,'admin_registered_business_for_offers','business',v_id,jsonb_build_object('authorisation_reference',trim(p_authorisation),'ownership_claimed',false,'location_method','public_postcode'));
  return v_id;
end $$;

notify pgrst,'reload schema';
