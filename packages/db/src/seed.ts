import { db, schema } from "./index";

async function seed() {
  console.log("Seeding database...");
  
  // Seed membres
  const [admin] = await db.insert(schema.membre).values({
    nom: "Admin Kiveclair",
    email: "admin@kiveclair.com",
    role: "admin",
    statut: "approved",
  }).returning();

  // Seed articles
  await db.insert(schema.article).values([
    {
      titre: "Bitcoin comme infrastructure de résilience en RDC",
      slug: "bitcoin-resilience-rdc",
      contenu: "Face à l'inflation et au manque d'infrastructure bancaire classique, Bitcoin s'impose non pas comme une spéculation...",
      categorie: "Bitcoin",
      auteurId: admin.id,
      statut: "approved",
    },
    {
      titre: "Article en attente de modération",
      slug: "article-en-attente",
      contenu: "Ceci est un test pour l'interface admin.",
      categorie: "IA",
      auteurId: admin.id,
      statut: "pending",
    }
  ]);

  // Seed Veille
  await db.insert(schema.veille).values([
    {
      titre: "Un modèle léger tourne désormais sur téléphone en swahili",
      resume: "Démonstration locale d'un assistant de traduction swahili-français...",
      source: "Kiveclair AI Lab",
      date: "2026-07-19",
      statut: "approved",
    }
  ]);

  console.log("Seeding done!");
  process.exit(0);
}

seed().catch(console.error);
