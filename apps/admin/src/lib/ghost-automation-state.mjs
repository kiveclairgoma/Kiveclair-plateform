export function buildGhostAutomationOutput(generated) {
  const status = generated.result.status === "draft" ? "draft" : "published";
  return {
    ghost: generated.result,
    article: generated.article,
    sourceUrl: generated.sourceUrl,
    title: generated.article.title,
    slug: generated.article.slug,
    aiProvider: generated.aiProvider,
    aiModel: generated.aiModel,
    approval: status === "draft"
      ? { action: "pending", status }
      : { action: "explicit", status },
    telegramDelivery: { delivered: false, pending: true },
  };
}

export function withTelegramDelivery(output, delivery) {
  const hasMessageId = Number.isSafeInteger(delivery?.messageId) && delivery.messageId > 0;
  return {
    ...output,
    telegramDelivery: {
      delivered: Boolean(delivery?.ok && hasMessageId),
      ...(hasMessageId ? { messageId: delivery.messageId } : {}),
    },
  };
}
