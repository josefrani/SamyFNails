create or replace function public.samy_get_client_upcoming_booking(
  p_client_phone text,
  p_client_name text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_booking jsonb;
  v_phone text;
  v_name text;
begin
  v_phone := pg_catalog.regexp_replace(coalesce(p_client_phone, ''), '[^0-9]', '', 'g');
  v_name := pg_catalog.lower(pg_catalog.btrim(coalesce(p_client_name, '')));

  if pg_catalog.length(v_phone) < 8
     or pg_catalog.length(v_phone) > 20
     or pg_catalog.length(v_name) < 2
     or pg_catalog.length(v_name) > 200 then
    return null;
  end if;

  select pg_catalog.jsonb_build_object(
    'id', b.id::text,
    'name', b.client_name,
    'bookingDate', b.booking_date::text,
    'startTime', pg_catalog.left(b.start_time::text, 5),
    'serviceLabel', coalesce((
      select pg_catalog.string_agg(s.name, ' + ' order by s.name)
      from pg_catalog.jsonb_array_elements_text(
        case
          when pg_catalog.left(coalesce(b.notes, ''), 17) = '[[SAMY_NAILS_V1]]'
          then (pg_catalog.substr(b.notes, 18)::jsonb -> 'service_ids')
          else '[]'::jsonb
        end
      ) as requested(service_id)
      join public.services s on s.id::text = requested.service_id
    ), 'Tu turno en Samy F. Nails'),
    'status', b.status
  )
  into v_booking
  from public.bookings b
  where pg_catalog.regexp_replace(coalesce(b.client_phone, ''), '[^0-9]', '', 'g') = v_phone
    and pg_catalog.lower(pg_catalog.btrim(coalesce(b.client_name, ''))) = v_name
    and b.booking_date >= current_date
    and b.status in ('pendiente', 'confirmado')
  order by b.booking_date asc, b.start_time asc
  limit 1;

  return v_booking;
exception
  when others then
    return null;
end;
$function$;

revoke all on function public.samy_get_client_upcoming_booking(text, text) from public;
grant execute on function public.samy_get_client_upcoming_booking(text, text) to anon, authenticated;
