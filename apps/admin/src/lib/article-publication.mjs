const MEDIA_ASSET = /^\/images\/articles\/[a-z0-9][a-z0-9._/-]*$/i;
const MARKDOWN_LINK = /\[[^\]\n]+\]\((https:\/\/[^)\s]+)\)/gi;

export function isArticleCoverImage(value) {
  const coverImage = String(value ?? "").trim();
  if (MEDIA_ASSET.test(coverImage) && !coverImage.includes("..")) return true;
  try {
    const url = new URL(coverImage);
    return url.protocol === "https:" && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function hasArticleHttpsLink(value) {
  const contenu = String(value ?? "");
  MARKDOWN_LINK.lastIndex = 0;
  let match;
  while ((match = MARKDOWN_LINK.exec(contenu)) !== null) {
    try {
      const url = new URL(match[1]);
      if (url.protocol === "https:" && Boolean(url.hostname) && !url.username && !url.password) return true;
    } catch {
      // Continuer jusqu’au prochain lien Markdown.
    }
  }
  return false;
}

export function articlePublicationErrors(article) {
  const errors = [];
  if (!isArticleCoverImage(article?.coverImage)) errors.push("IMAGE_COUVERTURE_REQUISE");
  if (!hasArticleHttpsLink(article?.contenu)) errors.push("LIEN_HTTPS_REQUIS");
  return errors;
}
