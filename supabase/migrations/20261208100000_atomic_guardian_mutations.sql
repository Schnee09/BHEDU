CREATE TABLE IF NOT EXISTS public.guardians (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name VARCHAR NOT NULL,
  relationship VARCHAR CHECK (
    relationship IN ('father', 'mother', 'guardian', 'grandparent', 'sibling', 'other')
  ),
  phone VARCHAR,
  email VARCHAR,
  address TEXT,
  is_primary_contact BOOLEAN DEFAULT FALSE,
  is_emergency_contact BOOLEAN DEFAULT FALSE,
  occupation VARCHAR,
  workplace VARCHAR,
  work_phone VARCHAR,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.guardians ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS guardians_student_id_idx
  ON public.guardians (student_id);

WITH ranked_primary_guardians AS (
  SELECT
    id,
    row_number() OVER (
      PARTITION BY student_id
      ORDER BY updated_at DESC NULLS LAST, created_at DESC NULLS LAST, id
    ) AS position
  FROM public.guardians
  WHERE is_primary_contact = TRUE
)
UPDATE public.guardians AS guardian
SET is_primary_contact = FALSE,
    updated_at = NOW()
FROM ranked_primary_guardians AS ranked
WHERE guardian.id = ranked.id
  AND ranked.position > 1;

CREATE UNIQUE INDEX IF NOT EXISTS guardians_one_primary_per_student_idx
  ON public.guardians (student_id)
  WHERE is_primary_contact = TRUE;

CREATE OR REPLACE FUNCTION public.create_guardian_atomic(
  p_student_id UUID,
  p_name TEXT,
  p_relationship TEXT DEFAULT 'guardian',
  p_phone TEXT DEFAULT NULL,
  p_email TEXT DEFAULT NULL,
  p_address TEXT DEFAULT NULL,
  p_is_primary_contact BOOLEAN DEFAULT FALSE,
  p_is_emergency_contact BOOLEAN DEFAULT FALSE,
  p_occupation TEXT DEFAULT NULL,
  p_workplace TEXT DEFAULT NULL,
  p_work_phone TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS public.guardians
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_guardian public.guardians;
BEGIN
  IF btrim(COALESCE(p_name, '')) = '' THEN
    RAISE EXCEPTION 'Guardian name is required';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('guardian_primary:' || p_student_id::TEXT, 0));

  IF COALESCE(p_is_primary_contact, FALSE) THEN
    UPDATE public.guardians
    SET is_primary_contact = FALSE,
        updated_at = NOW()
    WHERE student_id = p_student_id
      AND is_primary_contact = TRUE;
  END IF;

  INSERT INTO public.guardians (
    student_id, name, relationship, phone, email, address,
    is_primary_contact, is_emergency_contact, occupation,
    workplace, work_phone, notes
  )
  VALUES (
    p_student_id, btrim(p_name), COALESCE(p_relationship, 'guardian'),
    p_phone, p_email, p_address, COALESCE(p_is_primary_contact, FALSE),
    COALESCE(p_is_emergency_contact, FALSE), p_occupation,
    p_workplace, p_work_phone, p_notes
  )
  RETURNING * INTO v_guardian;

  RETURN v_guardian;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_guardian_atomic(
  p_id UUID,
  p_student_id UUID,
  p_updates JSONB
)
RETURNS public.guardians
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_existing public.guardians;
  v_updated public.guardians;
  v_is_primary BOOLEAN;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('guardian_primary:' || p_student_id::TEXT, 0));

  SELECT * INTO v_existing
  FROM public.guardians
  WHERE id = p_id
    AND student_id = p_student_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF p_updates ? 'name' AND btrim(COALESCE(p_updates->>'name', '')) = '' THEN
    RAISE EXCEPTION 'Guardian name cannot be empty';
  END IF;

  v_is_primary := CASE
    WHEN p_updates ? 'is_primary_contact'
      THEN COALESCE((p_updates->>'is_primary_contact')::BOOLEAN, FALSE)
    ELSE v_existing.is_primary_contact
  END;

  IF v_is_primary THEN
    UPDATE public.guardians
    SET is_primary_contact = FALSE,
        updated_at = NOW()
    WHERE student_id = p_student_id
      AND is_primary_contact = TRUE
      AND id <> p_id;
  END IF;

  UPDATE public.guardians
  SET name = CASE WHEN p_updates ? 'name' THEN btrim(p_updates->>'name') ELSE v_existing.name END,
      relationship = CASE WHEN p_updates ? 'relationship' THEN p_updates->>'relationship' ELSE v_existing.relationship END,
      phone = CASE WHEN p_updates ? 'phone' THEN p_updates->>'phone' ELSE v_existing.phone END,
      email = CASE WHEN p_updates ? 'email' THEN p_updates->>'email' ELSE v_existing.email END,
      address = CASE WHEN p_updates ? 'address' THEN p_updates->>'address' ELSE v_existing.address END,
      is_primary_contact = v_is_primary,
      is_emergency_contact = CASE WHEN p_updates ? 'is_emergency_contact' THEN COALESCE((p_updates->>'is_emergency_contact')::BOOLEAN, FALSE) ELSE v_existing.is_emergency_contact END,
      occupation = CASE WHEN p_updates ? 'occupation' THEN p_updates->>'occupation' ELSE v_existing.occupation END,
      workplace = CASE WHEN p_updates ? 'workplace' THEN p_updates->>'workplace' ELSE v_existing.workplace END,
      work_phone = CASE WHEN p_updates ? 'work_phone' THEN p_updates->>'work_phone' ELSE v_existing.work_phone END,
      notes = CASE WHEN p_updates ? 'notes' THEN p_updates->>'notes' ELSE v_existing.notes END,
      updated_at = NOW()
  WHERE id = p_id
    AND student_id = p_student_id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.create_guardian_atomic(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN, TEXT, TEXT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_guardian_atomic(UUID, UUID, JSONB)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_guardian_atomic(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN, TEXT, TEXT, TEXT, TEXT)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.update_guardian_atomic(UUID, UUID, JSONB)
  TO service_role;
