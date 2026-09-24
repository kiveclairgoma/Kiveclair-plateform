/**
 * Rendu markdown ultra-minimal et SÛR pour le README des outils.
 *
 * On n'importe PAS de lib markdown lourde : on gère les cas simples
 * (titres, listes, blocs de code, code inline, paragraphes) et on
 * ÉCHAPPE systématiquement le HTML pour éviter toute injection.
 *
 * Retourne du HTML déjà échappé/construit — à injecter via set:html.
 */

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Transforme le code inline `...` et le gras **...** dans une ligne déjà échappée.
function inline(s: string): string {
  return s
    .replace(/`([^`]+)`/g, '<code class="rounded bg-sunken px-1.5 py-0.5 font-mono text-[0.85em] text-teal-dark">$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, "<strong class='font-semibold text-text'>$1</strong>");
}

export function renderReadme(md: string | null | undefined): string {
  if (!md || !md.trim()) {
    return '<p class="text-muted font-mono text-sm">// aucun README disponible</p>';
  }

  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  let inCode = false;
  let codeBuf: string[] = [];
  let listOpen = false;

  const closeList = () => {
    if (listOpen) {
      out.push("</ul>");
      listOpen = false;
    }
  };

  for (const raw of lines) {
    const line = raw.trimEnd();

    // Bloc de code ```lang ... ```
    if (/^```/.test(line.trim())) {
      if (!inCode) {
        closeList();
        inCode = true;
        codeBuf = [];
      } else {
        inCode = false;
        out.push(
          `<pre class="my-3 overflow-x-auto rounded-composant border border-bord bg-sunken p-4 font-mono text-sm text-teal-dark"><code>${escapeHtml(
            codeBuf.join("\n"),
          )}</code></pre>`,
        );
        codeBuf = [];
      }
      continue;
    }
    if (inCode) {
      codeBuf.push(line);
      continue;
    }

    // Titres
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) {
      closeList();
      const level = h[1].length;
      // Le nom de l'outil occupe le seul H1 de la page : on décale les titres
      // du README d'un niveau (H1 → H2) pour garder une hiérarchie unique.
      const tag = level + 1;
      const sizes = { 1: "text-2xl", 2: "text-xl", 3: "text-lg", 4: "text-base" };
      const cls = sizes[level as 1 | 2 | 3 | 4];
      out.push(
        `<h${tag} class="${cls} mt-6 mb-2 font-title font-bold text-text">${inline(
          escapeHtml(h[2]),
        )}</h${tag}>`,
      );
      continue;
    }

    // Liste à puces
    const li = /^[-*]\s+(.*)$/.exec(line);
    if (li) {
      if (!listOpen) {
        out.push('<ul class="my-2 list-disc space-y-1 pl-5 text-muted">');
        listOpen = true;
      }
      out.push(`<li>${inline(escapeHtml(li[1]))}</li>`);
      continue;
    }

    // Ligne vide
    if (line.trim() === "") {
      closeList();
      continue;
    }

    // Paragraphe
    closeList();
    out.push(`<p class="my-2 text-muted">${inline(escapeHtml(line))}</p>`);
  }

  closeList();
  if (inCode) {
    // bloc non fermé : on rend quand même
    out.push(
      `<pre class="my-3 overflow-x-auto rounded-composant border border-bord bg-sunken p-4 font-mono text-sm text-teal-dark"><code>${escapeHtml(
        codeBuf.join("\n"),
      )}</code></pre>`,
    );
  }

  return out.join("\n");
}
