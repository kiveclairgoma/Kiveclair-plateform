-- Insertion des 3 dépenses de développement du 23 juillet 2026
-- 1. OpenRouter + GPT Pro : 135 $
-- 2. Chatwoot (1 mois) : 20 $
-- 3. VPS KVM4 (12 mois) : 185 $
-- Sous-total Développement : 340 $

DO $$
DECLARE
    v_created_by uuid;
BEGIN
    -- Récupérer l'identifiant legacy pour Mosengo ou le premier membre admin/hq disponible
    SELECT id INTO v_created_by FROM teem_legacy_identity LIMIT 1;

    INSERT INTO teem_transaction (id, date_str, description, montant, type, categorie, par, created_at, created_by)
    VALUES 
        (gen_random_uuid(), '2026-07-23', 'OpenRouter + GPT Pro', 135.00, 'debit', 'Développement', 'Mosengo', '2026-07-23 10:00:00+00', v_created_by),
        (gen_random_uuid(), '2026-07-23', 'Chatwoot (1 mois)', 20.00, 'debit', 'Développement', 'Mosengo', '2026-07-23 10:05:00+00', v_created_by),
        (gen_random_uuid(), '2026-07-23', 'VPS KVM4 (12 mois)', 185.00, 'debit', 'Développement', 'Mosengo', '2026-07-23 10:10:00+00', v_created_by)
    ON CONFLICT (id) DO NOTHING;
END $$;
