import { randomUUID } from "node:crypto";
import { db, eq, schema } from "@kiveclair/db";

const CHATWOOT_AI_SETTING = "chatwoot_ai_enabled";

export async function getChatwootAiEnabled(): Promise<boolean> {
  const rows = await db
    .select({ value: schema.teemSetting.value })
    .from(schema.teemSetting)
    .where(eq(schema.teemSetting.key, CHATWOOT_AI_SETTING))
    .limit(1);
  return rows[0]?.value !== "false";
}

export async function setChatwootAiEnabled(enabled: boolean): Promise<boolean> {
  await db
    .insert(schema.teemSetting)
    .values({
      id: randomUUID(),
      key: CHATWOOT_AI_SETTING,
      value: String(enabled),
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: schema.teemSetting.key,
      set: { value: String(enabled), updatedAt: new Date() },
    });
  return enabled;
}
