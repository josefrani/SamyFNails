-- Add the agreed 30-minute buffer once after summing sequential service groups.
-- Parallel-service grouping remains unchanged. Existing bookings are not modified.
DO $$
DECLARE
  v_definition text;
  v_updated text;
BEGIN
  SELECT pg_get_functiondef(
    'public.samy_create_booking(text,text,date,time without time zone,jsonb,text)'::regprocedure
  ) INTO v_definition;

  v_updated := regexp_replace(
    v_definition,
    'coalesce\s*\(\s*sum\(\(group_value ->> ''duration_minutes''\)::integer\),\s*0\s*\)',
    'coalesce(sum((group_value ->> ''duration_minutes'')::integer), 0) + 30'
  );

  IF v_updated <> v_definition THEN
    EXECUTE v_updated;
  ELSIF position(
    'coalesce(sum((group_value ->> ''duration_minutes'')::integer), 0) + 30'
    in v_definition
  ) = 0 THEN
    RAISE EXCEPTION 'Could not apply the 30-minute booking buffer safely.';
  END IF;
END $$;
