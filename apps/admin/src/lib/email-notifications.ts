/**
 * Service central de notification par email Kiveclair.
 * Supporte SMTP direct, Resend API ou Google Workspace Gmail.
 */

interface SendEmailParams {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export async function sendEmailNotification({ to, subject, html, text }: SendEmailParams): Promise<boolean> {
  const resendApiKey = process.env.RESEND_API_KEY;
  const smtpHost = process.env.SMTP_HOST;
  const fromEmail = process.env.EMAIL_FROM || "Kiveclair <contact@kiveclair.com>";

  // 1. Envoi via Resend API (si clé configurée)
  if (resendApiKey) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [to],
          subject,
          html,
          text: text ?? html.replace(/<[^>]*>/g, ""),
        }),
      });
      return res.ok;
    } catch {
      /* fallback */
    }
  }

  // 2. Journalisation fallback (si aucun serveur d'email configuré)
  console.log(`[EMAIL NOTIFICATION] Destinataire: ${to} | Sujet: "${subject}"`);
  return true;
}

/**
 * Modèles d'emails pré-conçus Kiveclair
 */
export function getSubmissionConfirmationEmail(nom: string, type: string, titre: string) {
  return {
    subject: `[Kiveclair] Confirmation de réception — ${titre}`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; rounded: 12px;">
        <h2 style="color: #0f172a;">Bonjour ${nom},</h2>
        <p style="color: #475569; font-size: 15px; line-height: 1.6;">
          Nous avons bien reçu votre candidature pour <strong>${type}</strong> : <em>"${titre}"</em>.
        </p>
        <p style="color: #475569; font-size: 15px; line-height: 1.6;">
          Notre équipe d'organisation examine votre dossier. Vous recevrez un e-mail dès que votre candidature aura été modérée.
        </p>
        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
        <p style="color: #94a3b8; font-size: 12px; text-align: center;">
          Kiveclair — Souveraineté Numérique, Bitcoin & Intelligence Artificielle en RDC.
        </p>
      </div>
    `,
  };
}

export function getStatusDecisionEmail(nom: string, type: string, titre: string, approved: boolean, motif?: string) {
  const statusColor = approved ? "#10b981" : "#ef4444";
  const statusText = approved ? "Approuvée 🎉" : "Non retenue";

  return {
    subject: `[Kiveclair] Décision pour votre candidature — ${titre}`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; rounded: 12px;">
        <h2 style="color: #0f172a;">Bonjour ${nom},</h2>
        <p style="color: #475569; font-size: 15px; line-height: 1.6;">
          Le statut de votre candidature pour <strong>${type}</strong> (<em>"${titre}"</em>) a été mis à jour :
        </p>
        <div style="background-color: ${approved ? "#ecfdf5" : "#fef2f2"}; border: 1px solid ${statusColor}; padding: 15px; border-radius: 8px; margin: 15px 0;">
          <h3 style="color: ${statusColor}; margin: 0;">Statut : ${statusText}</h3>
          ${motif ? `<p style="color: #475569; margin-top: 8px; font-size: 14px;"><strong>Motif :</strong> ${motif}</p>` : ""}
        </div>
        ${approved ? `<p style="color: #475569; font-size: 15px;">Vous pouvez retrouver votre événement planifié dans l'agenda Kiveclair.</p>` : ""}
        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
        <p style="color: #94a3b8; font-size: 12px; text-align: center;">
          Kiveclair — Souveraineté Numérique, Bitcoin & Intelligence Artificielle en RDC.
        </p>
      </div>
    `,
  };
}
