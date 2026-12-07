-- Las reclamaciones se validan y registran por la Edge Function y su RPC de servicio.
-- Mantener lectura y actualización administrativa; quitar la inserción directa del cliente.
REVOKE INSERT, DELETE ON public.reclamaciones_libro FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON public.reclamaciones_libro TO authenticated;
GRANT ALL ON public.reclamaciones_libro TO service_role;

DROP POLICY IF EXISTS "Insercion publica de reclamaciones" ON public.reclamaciones_libro;

-- La base histórica puede contener correlativos numéricos previos a la secuencia.
-- Sincronizarla evita reutilizar un código ya registrado.
DO $$
DECLARE
  v_ultimo_correlativo BIGINT;
BEGIN
  SELECT max((regexp_match(codigo_correlativo, '-([0-9]+)$'))[1]::BIGINT)
  INTO v_ultimo_correlativo
  FROM public.reclamaciones_libro
  WHERE codigo_correlativo ~ '-[0-9]+$';

  PERFORM setval(
    'public.seq_reclamaciones_correlativo',
    COALESCE(v_ultimo_correlativo, 1),
    v_ultimo_correlativo IS NOT NULL
  );
END;
$$;
