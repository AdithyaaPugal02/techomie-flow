-- 1) Fix parameter substitution in techomie_exec.
--
-- The previous version replaced $N placeholders one at a time with
-- replace(). A parameter value that itself contained text such as "$1" was
-- rewritten again by a later pass, inside its own quotes, which let a crafted
-- value break out of the string literal (SQL injection with SECURITY DEFINER
-- rights). This version splits the query on placeholders once and stitches
-- the quoted values back in, so substituted text is never scanned again.
CREATE OR REPLACE FUNCTION public.techomie_exec(query_text text, query_params jsonb DEFAULT '[]'::jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  source text := regexp_replace(query_text, ';\s*$', '');
  rendered text := '';
  pieces text[];
  refs text[];
  param_index integer;
  param_count integer := jsonb_array_length(COALESCE(query_params, '[]'::jsonb));
  result jsonb := '[]'::jsonb;
  i integer;
BEGIN
  pieces := regexp_split_to_array(source, '\$[0-9]+');
  SELECT COALESCE(array_agg(m[1] ORDER BY ord), ARRAY[]::text[])
    INTO refs
    FROM regexp_matches(source, '\$([0-9]+)', 'g') WITH ORDINALITY AS t(m, ord);

  rendered := pieces[1];
  FOR i IN 1..COALESCE(array_length(refs, 1), 0) LOOP
    param_index := refs[i]::integer;
    IF param_index < 1 OR param_index > param_count THEN
      RAISE EXCEPTION 'techomie_exec: missing value for parameter $%', param_index;
    END IF;
    rendered := rendered
      || CASE
           WHEN query_params -> (param_index - 1) = 'null'::jsonb THEN 'NULL'
           ELSE quote_literal(query_params ->> (param_index - 1))
         END
      || pieces[i + 1];
  END LOOP;

  IF rendered ~* '^\s*(SELECT|WITH)(\s|$)' THEN
    EXECUTE 'SELECT COALESCE(jsonb_agg(to_jsonb(_row)), ''[]''::jsonb) FROM (' || rendered || ') AS _row' INTO result;
  ELSIF rendered ~* '^\s*(INSERT|UPDATE|DELETE)(\s|$)' AND rendered ~* '(^|\s)RETURNING(\s|$)' THEN
    EXECUTE 'WITH _affected AS (' || rendered || ') SELECT COALESCE(jsonb_agg(to_jsonb(_row)), ''[]''::jsonb) FROM _affected AS _row' INTO result;
  ELSE
    EXECUTE rendered;
  END IF;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.techomie_exec(text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.techomie_exec(text, jsonb) TO service_role;

-- 2) Turn on row-level security for every table in the public schema.
--
-- The app talks to Postgres only through techomie_exec with the service role
-- key, which bypasses RLS, so nothing changes for the app. With no policies,
-- the public "anon" and "authenticated" API roles can no longer read or write
-- these tables through Supabase's REST API.
DO $$
DECLARE
  t record;
BEGIN
  FOR t IN SELECT schemaname, tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', t.schemaname, t.tablename);
  END LOOP;
END;
$$;
