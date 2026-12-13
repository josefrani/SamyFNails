create or replace function public.samy_get_client_booking(
  p_booking_id text,
  p_client_phone text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_booking jsonb;
begin
  if nullif(pg_catalog.btrim(p_booking_id), '') is null
     or nullif(pg_catalog.btrim(p_client_phone), '') is null
     or pg_catalog.length(p_booking_id) > 64
     or pg_catalog.length(p_client_phone) > 80 then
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
  where b.id::text = p_booking_id
    and pg_catalog.regexp_replace(coalesce(b.client_phone, ''), '[^0-9]', '', 'g')
        = pg_catalog.regexp_replace(p_client_phone, '[^0-9]', '', 'g')
    and b.booking_date >= current_date
    and b.status in ('pendiente', 'confirmado')
  limit 1;

  return v_booking;
exception
  when others then
    return null;
end;
$function$;

revoke all on function public.samy_get_client_booking(text, text) from public;
grant execute on function public.samy_get_client_booking(text, text) to anon, authenticated;
