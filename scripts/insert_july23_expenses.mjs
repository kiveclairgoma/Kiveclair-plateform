import { db, schema } from "@kiveclair/db";
import { v4 as uuidv4 } from "uuid";

async function main() {
  console.log("Insertion des 3 dépenses du 23 juillet 2026...");
  
  const identities = await db.select().from(schema.teemLegacyIdentity).limit(1);
  const createdBy = identities[0]?.id || null;

  const expenses = [
    {
      id: uuidv4(),
      dateStr: "2026-07-23",
      description: "OpenRouter + GPT Pro",
      montant: "135.00",
      type: "debit",
      categorie: "Développement",
      par: "Mosengo",
      createdAt: new Date("2026-07-23T10:00:00Z"),
      createdBy,
    },
    {
      id: uuidv4(),
      dateStr: "2026-07-23",
      description: "Chatwoot (1 mois)",
      montant: "20.00",
      type: "debit",
      categorie: "Développement",
      par: "Mosengo",
      createdAt: new Date("2026-07-23T10:05:00Z"),
      createdBy,
    },
    {
      id: uuidv4(),
      dateStr: "2026-07-23",
      description: "VPS KVM4 (12 mois)",
      montant: "185.00",
      type: "debit",
      categorie: "Développement",
      par: "Mosengo",
      createdAt: new Date("2026-07-23T10:10:00Z"),
      createdBy,
    },
  ];

  for (const exp of expenses) {
    await db.insert(schema.teemTransaction).values(exp);
    console.log(`✓ Ajouté : ${exp.description} (${exp.montant} $)`);
  }

  console.log("✅ Les 3 dépenses ont été enregistrées avec succès (Total : 340 $).");
  process.exit(0);
}

main().catch((err) => {
  console.error("Erreur lors de l'insertion :", err);
  process.exit(1);
});
