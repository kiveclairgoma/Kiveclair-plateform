import postgres from "postgres";

const DATABASE_URL = process.env.DATABASE_URL?.trim() || (process.env.NODE_ENV === "production" ? "" : "postgres://localhost:5432/kiveclair");
if (!DATABASE_URL) {
  console.error("FATAL: DATABASE_URL is required.");
  process.exit(1);
}

async function main() {
  const sql = postgres(DATABASE_URL, { max: 1 });

  try {
    // 1. Fetch members
    const members = await sql`SELECT id, nom, email, role, statut FROM membre ORDER BY id ASC`;
    console.log("Current members in DB:", members);

    // 2. Find Samson Hangi or pick member id 3/4
    let samson = members.find((m) =>
      String(m.nom || "").toLowerCase().includes("samson") ||
      String(m.email || "").toLowerCase().includes("samson")
    );

    if (!samson) {
      const legacyRows = await sql`SELECT * FROM teem_legacy_identity`;
      console.log("Legacy identity rows:", legacyRows);
      const legacySamson = legacyRows.find((r) =>
        String(r.nom || "").toLowerCase().includes("samson") ||
        String(r.email || "").toLowerCase().includes("samson")
      );
      if (legacySamson) {
        samson = members.find((m) => Number(m.id) === Number(legacySamson.membre_id));
      }
    }

    if (!samson && members.length > 2) {
      // Pick member 3 or 4 to assign as Samson HANGI
      samson = members.find((m) => Number(m.id) === 3) || members[2];
    }

    if (!samson) {
      console.log("No member found to assign.");
      process.exit(1);
    }

    const memberId = Number(samson.id);
    console.log(`Updating Member ID ${memberId} (${samson.email}) to Samson HANGI with Lead Média & Lead Événements roles...`);

    // 3. Update member name, role to lead, statut to approved
    await sql`
      UPDATE membre 
      SET nom = 'Samson HANGI', role = 'lead'::role_membre, statut = 'approved'::statut_moderation
      WHERE id = ${memberId}
    `;

    // 4. Deactivate old assignments
    await sql`
      UPDATE role_assignment 
      SET active = false 
      WHERE membre_id = ${memberId}
    `;

    // 5. Insert active role assignments for 'media' and 'events'
    for (const scope of ["media", "events"]) {
      await sql`
        INSERT INTO role_assignment (membre_id, scope, role, active)
        VALUES (${memberId}, ${scope}, 'lead', true)
        ON CONFLICT (membre_id, scope, role) 
        DO UPDATE SET active = true
      `;
    }

    const updatedMember = await sql`SELECT id, nom, email, role, statut FROM membre WHERE id = ${memberId}`;
    const assignments = await sql`SELECT membre_id, scope, role, active FROM role_assignment WHERE membre_id = ${memberId} AND active = true`;

    console.log("✓ Samson HANGI updated successfully:", updatedMember[0]);
    console.log("✓ Active Role Assignments:", assignments);

  } finally {
    await sql.end();
  }
}

main().catch(console.error);
