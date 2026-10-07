INSERT INTO projet_communaute (titre, thematique, description, impact_vise, etape, type_soutien, statut, site_url)
SELECT * FROM (VALUES
  ('MaShop', 'entrepreneuriat'::pilier, 'Plateforme e-commerce qui permet aux commercants de vendre en ligne et de se faire connaitre au-dela de leur quartier.', NULL::text, 'En activite', '[]'::jsonb, 'approved'::statut_moderation, 'https://mashop.kwetubest.com/'),
  ('Afia Bora Kwetu', 'entrepreneuriat'::pilier, 'Initiative communautaire portee par Isaac Boroto, dediee au bien-etre et a la sante de la communaute.', NULL, 'En activite', '[]'::jsonb, 'approved'::statut_moderation, 'https://www.facebook.com/isaac.boroto/'),
  ('UpeoChora', 'entrepreneuriat'::pilier, 'Projet entrepreneurial presente a la communaute : innovation au service des jeunes et des opportunites locales.', NULL, 'En activite', '[]'::jsonb, 'approved'::statut_moderation, 'https://www.facebook.com/UpeoChora/'),
  ('Imara Service', 'entrepreneuriat'::pilier, 'Entreprise facilitatrice du meetup Entrepreneuriat : services professionnels au service de la communaute de Goma.', NULL, 'En activite', '[]'::jsonb, 'approved'::statut_moderation, 'https://www.facebook.com/profile.php?id=61589163420133')
) AS v(titre, thematique, description, impact_vise, etape, type_soutien, statut, site_url)
WHERE NOT EXISTS (SELECT 1 FROM projet_communaute p WHERE p.titre = v.titre);
