-- Incrementa el límite en una sola operación para evitar carreras en la primera solicitud.
CREATE OR REPLACE FUNCTION public.verificar_rate_limit(
  p_ip_hash TEXT,
  p_endpoint TEXT,
  p_max_intentos INT DEFAULT 10,
  p_ventana_segundos INT DEFAULT 60
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_ahora TIMESTAMPTZ := pg_catalog.clock_timestamp();
  v_intentos INT;
  v_primera_peticion TIMESTAMPTZ;
BEGIN
  IF p_ip_hash IS NULL OR pg_catalog.btrim(p_ip_hash) = ''
    OR p_endpoint IS NULL OR pg_catalog.btrim(p_endpoint) = ''
    OR p_max_intentos NOT BETWEEN 1 AND 1000
    OR p_ventana_segundos NOT BETWEEN 1 AND 86400 THEN
    RETURN pg_catalog.jsonb_build_object('permitido', false, 'error', 'Parámetros inválidos');
  END IF;

  INSERT INTO public.rate_limits_ip AS limite (
    ip_hash, endpoint, intentos, primera_peticion, bloqueado_hasta
  ) VALUES (
    p_ip_hash, p_endpoint, 1, v_ahora, NULL
  )
  ON CONFLICT (ip_hash, endpoint) DO UPDATE SET
    intentos = CASE
      WHEN v_ahora >= limite.primera_peticion + pg_catalog.make_interval(secs => p_ventana_segundos)
        THEN 1
      ELSE limite.intentos + 1
    END,
    primera_peticion = CASE
      WHEN v_ahora >= limite.primera_peticion + pg_catalog.make_interval(secs => p_ventana_segundos)
        THEN v_ahora
      ELSE limite.primera_peticion
    END,
    bloqueado_hasta = NULL
  RETURNING intentos, primera_peticion INTO v_intentos, v_primera_peticion;

  IF v_intentos > p_max_intentos THEN
    UPDATE public.rate_limits_ip
    SET bloqueado_hasta = v_primera_peticion + pg_catalog.make_interval(secs => p_ventana_segundos)
    WHERE ip_hash = p_ip_hash AND endpoint = p_endpoint;
    RETURN pg_catalog.jsonb_build_object('permitido', false, 'restantes', 0);
  END IF;

  RETURN pg_catalog.jsonb_build_object('permitido', true, 'restantes', p_max_intentos - v_intentos);
END;
$$;

REVOKE ALL ON FUNCTION public.verificar_rate_limit(TEXT, TEXT, INT, INT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verificar_rate_limit(TEXT, TEXT, INT, INT)
  TO service_role;
