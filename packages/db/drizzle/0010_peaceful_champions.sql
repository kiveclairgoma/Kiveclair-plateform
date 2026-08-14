ALTER TABLE "article" ADD COLUMN "cover_image" text;

UPDATE "article"
SET "cover_image" = CASE "slug"
  WHEN 'rag-ou-graphrag-comment-donner-plus-de-contexte-a-une-ia'
    THEN 'https://media.kiveclair.com/images/articles/rag-graphrag-contexte-ia.png'
  WHEN 'aveugle-depuis-5-ans-elena-rouvre-les-yeux'
    THEN 'https://media.kiveclair.com/images/articles/vision-ia-medecine.png'
  ELSE 'https://media.kiveclair.com/images/generated/hero_media.png'
END
WHERE "cover_image" IS NULL;

ALTER TABLE "article" ALTER COLUMN "cover_image" SET NOT NULL;