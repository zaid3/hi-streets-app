-- Authorised super-admin publishing. Does not grant ownership/membership or permit regular admins to use these RPCs.
create or replace function public.admin_search_directory_for_offers(p_query text)
returns table(id uuid,name text,category text,address text,source text)
language plpgsql stable security definer set search_path=public as $$
begin
  if auth.uid() is null or public.current_user_role() is distinct from 'super_admin' then raise exception 'super admin required'; end if;
  if length(trim(coalesce(p_query,''))) < 2 or length(p_query)>100 then return; end if;
  return query select b.id,b.name,b.category,b.address,b.source from public.businesses b
    where b.verification_status='unclaimed' and b.claimed_by is null and b.source in ('osm','overture')
      and strpos(lower(b.name),lower(trim(p_query)))>0 order by b.name limit 30;
end $$;

create or replace function public.admin_approve_directory_for_offers(p_business_id uuid,p_authorisation text)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_uid uuid:=auth.uid(); v_row public.businesses%rowtype;
begin
  if v_uid is null or public.current_user_role() is distinct from 'super_admin' then raise exception 'super admin required'; end if;
  if length(trim(coalesce(p_authorisation,''))) not between 10 and 500 then raise exception 'record an authorisation reference (10–500 characters)'; end if;
  select * into v_row from public.businesses where id=p_business_id and verification_status='unclaimed' and claimed_by is null and source in ('osm','overture') for update;
  if not found then raise exception 'directory listing is not eligible for approval'; end if;
  if not exists(select 1 from public.boundaries where name='Newham' and st_covers(geom,v_row.geom)) then raise exception 'the listing must be inside Newham'; end if;
  update public.businesses set verification_status='verified',source='admin_registration',verified_at=now(),verified_via='admin_authorised_offer',updated_at=now() where id=p_business_id;
  insert into public.verification_events(business_id,method,outcome) values(p_business_id,'admin_authorised_offer','approved');
  insert into public.admin_audit_log(admin_id,action,target_type,target_id,metadata)
    values(v_uid,'admin_approved_directory_for_offers','business',p_business_id,jsonb_build_object('authorisation_reference',trim(p_authorisation),'previous_source',v_row.source,'ownership_claimed',false));
  return p_business_id;
end $$;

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
  insert into public.businesses(name,category,description,address,website,phone,email,geom,lat,lng,verification_status,source,verified_at,verified_via,created_at,updated_at)
    values(trim(p_name),trim(p_category),nullif(trim(coalesce(p_description,'')),''),trim(p_address),nullif(trim(coalesce(p_website,'')),''),nullif(trim(coalesce(p_phone,'')),''),nullif(trim(coalesce(p_email,'')),''),v_geom,p_lat,p_lng,'verified','admin_registration',now(),'admin_authorised_offer',now(),now()) returning id into v_id;
  insert into public.verification_events(business_id,method,outcome) values(v_id,'admin_authorised_offer','approved');
  insert into public.admin_audit_log(admin_id,action,target_type,target_id,metadata) values(v_uid,'admin_registered_business_for_offers','business',v_id,jsonb_build_object('authorisation_reference',trim(p_authorisation),'ownership_claimed',false,'location_method','public_postcode'));
  return v_id;
end $$;

create or replace function public.admin_publish_offer_on_behalf(
  p_business_id uuid,p_title text,p_body text,p_expires_at timestamptz,p_redemption text,p_terms text,p_authorisation text
) returns uuid language plpgsql security definer set search_path=public as $$
declare v_uid uuid:=auth.uid(); v_id uuid; v_reason text;
begin
  if v_uid is null or public.current_user_role() is distinct from 'super_admin' then raise exception 'super admin required'; end if;
  if length(trim(coalesce(p_authorisation,''))) not between 10 and 500 then raise exception 'record a business authorisation reference'; end if;
  if length(trim(coalesce(p_redemption,''))) not between 3 and 300 or length(coalesce(p_terms,''))>600 then raise exception 'valid redemption instructions and terms required'; end if;
  if not public.histreets_text_is_safe(coalesce(p_redemption,'') || ' ' || coalesce(p_terms,'')) then raise exception 'offer instructions require correction'; end if;
  v_reason:=public.histreets_post_auto_approval_reason('offer',p_title,p_body,'Local offer',p_expires_at,null,null,null);
  if v_reason is distinct from 'approved' then raise exception 'offer requires correction: %',v_reason; end if;
  perform 1 from public.businesses where id=p_business_id and public.is_public_histreets_business(verification_status,source,claimed_by) for update;
  if not found then raise exception 'approved business required'; end if;
  if exists(select 1 from public.posts where business_id=p_business_id and type='offer' and status in ('live','pending') and expires_at>now() and lower(trim(title))=lower(trim(p_title))) then raise exception 'a matching current offer already exists'; end if;
  select public.create_verified_business_post_v2(p_business_id,'offer',p_title,p_body,'Local offer',p_expires_at,null,null,null,jsonb_build_object('redemption',trim(p_redemption),'terms',trim(coalesce(p_terms,'')))) into v_id;
  insert into public.admin_audit_log(admin_id,action,target_type,target_id,metadata) values(v_uid,'admin_published_offer_on_behalf','post',v_id,jsonb_build_object('authorisation_reference',trim(p_authorisation),'business_id',p_business_id));
  return v_id;
end $$;

revoke all on function public.admin_search_directory_for_offers(text) from public,anon;
revoke all on function public.admin_approve_directory_for_offers(uuid,text) from public,anon;
revoke all on function public.admin_register_business_for_offers(text,text,text,text,text,text,text,double precision,double precision,text) from public,anon;
revoke all on function public.admin_publish_offer_on_behalf(uuid,text,text,timestamptz,text,text,text) from public,anon;
grant execute on function public.admin_search_directory_for_offers(text) to authenticated;
grant execute on function public.admin_approve_directory_for_offers(uuid,text) to authenticated;
grant execute on function public.admin_register_business_for_offers(text,text,text,text,text,text,text,double precision,double precision,text) to authenticated;
grant execute on function public.admin_publish_offer_on_behalf(uuid,text,text,timestamptz,text,text,text) to authenticated;
notify pgrst,'reload schema';
