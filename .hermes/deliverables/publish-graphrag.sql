INSERT INTO article (titre, slug, contenu, categorie, auteur_id, date_pub, statut)
VALUES (
  'RAG ou GraphRAG : comment donner plus de contexte à une IA',
  'rag-ou-graphrag-comment-donner-plus-de-contexte-a-une-ia',
  $article$Une IA peut répondre avec tes propres documents sans avoir été entraînée dessus. C’est le rôle du RAG : retrouver des informations utiles, puis les donner au modèle au moment de répondre. GraphRAG ajoute une autre brique : il organise aussi les personnes, lieux, organisations, concepts et relations sous forme de graphe.

Le RAG classique part souvent d’une recherche sémantique. Un document est découpé en fragments, chaque fragment reçoit une représentation mathématique, puis le système récupère les passages les plus proches de la question. Cette méthode est simple, rapide et efficace pour une question précise : retrouver une procédure, une définition, une date ou un passage particulier.

Sa limite apparaît quand la réponse exige de relier plusieurs informations éloignées. Imagine un corpus où les réalisations d’une personne sont réparties dans plusieurs rapports. Aucun fragment ne contient à lui seul toute l’histoire. Une recherche « top-k » peut ramener quelques passages pertinents et laisser de côté des liens importants. Le problème n’est pas que le RAG oublie une conversation ; c’est que la recherche par fragments peut manquer une vue d’ensemble du corpus.

GraphRAG, le projet open source publié par Microsoft Research, construit une représentation structurée à partir des textes. Son pipeline découpe d’abord le corpus en unités, puis extrait des entités, leurs relations et des affirmations clés. Il regroupe ensuite le graphe en communautés et produit des résumés hiérarchiques. Au moment de la question, le système peut mobiliser ces structures plutôt que de dépendre uniquement de fragments isolés.

Microsoft documente plusieurs modes de recherche. Global Search s’appuie sur les résumés de communautés pour répondre à des questions générales sur l’ensemble du corpus. Local Search part d’une entité précise et explore ses voisins et les concepts associés. DRIFT Search combine cette exploration locale avec le contexte des communautés. Basic Search reste disponible quand une recherche vectorielle classique est le meilleur choix.

Il ne faut donc pas opposer les deux approches comme si l’une remplaçait toujours l’autre. Pour une base de FAQ ou un petit manuel, un RAG classique bien évalué peut être suffisant et moins coûteux. GraphRAG devient intéressant lorsque les questions demandent de « relier les points », de comparer plusieurs acteurs ou de résumer des thèmes dispersés dans beaucoup de documents.

Cette puissance a un coût. La construction du graphe utilise des modèles pour extraire les entités et les relations, puis générer des résumés. Microsoft avertit que l’indexation peut être coûteuse et recommande de commencer sur un petit corpus. Le projet précise aussi qu’il s’agit d’une démonstration méthodologique, pas d’un service Microsoft officiellement pris en charge. Les prompts doivent être adaptés aux données réelles et les résultats évalués.

Pour Kiveclair, un cas utile serait un assistant pédagogique relié aux parcours de l’Academy, aux fiches du Hub et aux événements. Une recherche classique répondrait bien à « comment installer cet outil ? ». Un graphe aiderait davantage avec « quels parcours, outils et événements peuvent accompagner une personne qui veut lancer un projet IA open source à Goma ? », car la réponse traverse plusieurs types de contenus et de relations.

La bonne démarche tient en quatre étapes : choisir une question réelle, commencer avec un petit ensemble de documents propres, comparer une recherche classique et GraphRAG sur les mêmes questions, puis mesurer la précision, les sources retrouvées, le coût et le temps de réponse. L’architecture la plus impressionnante n’est pas forcément la plus utile ; on garde celle qui répond mieux au besoin avec les ressources disponibles.

Sources : documentation officielle GraphRAG de Microsoft, https://microsoft.github.io/graphrag/ ; dépôt open source, https://github.com/microsoft/graphrag ; fil visuel à l’origine de cette synthèse, https://x.com/nicos_ai/status/2081798557414404173.

L’IA n’est pas de la magie. Comprendre comment elle retrouve et relie l’information permet de construire des outils plus fiables, depuis Goma comme ailleurs.$article$,
  'IA',
  NULL,
  NOW(),
  'approved'
)
ON CONFLICT (slug) DO UPDATE SET
  titre = EXCLUDED.titre,
  contenu = EXCLUDED.contenu,
  categorie = EXCLUDED.categorie,
  date_pub = EXCLUDED.date_pub,
  statut = EXCLUDED.statut;
