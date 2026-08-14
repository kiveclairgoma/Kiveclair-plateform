import assert from "node:assert/strict";
import test from "node:test";
import {
  canEnrollTelegramAccount,
  parseTelegramBinding,
  parseTelegramEnrollmentMap,
  resolveTelegramBinding,
  telegramBindingKey,
} from "./telegram-identity.mjs";

test("les deux comptes autorisés sont reliés à leurs vrais membres HQ", () => {
  const map = parseTelegramEnrollmentMap("stewarmuhindo:2:hq,mosengok:6:hq");
  assert.deepEqual(map.get("stewarmuhindo"), { username: "stewarmuhindo", membreId: 2, role: "hq" });
  assert.deepEqual(map.get("mosengok"), { username: "mosengok", membreId: 6, role: "hq" });
  assert.equal(telegramBindingKey("@MosengoK"), "telegram.identity.mosengok");
});

test("l’enrôlement exige /start dans une conversation privée", () => {
  const enrollmentMap = parseTelegramEnrollmentMap("stewarmuhindo:2:hq");
  assert.deepEqual(canEnrollTelegramAccount({ chatId: 42, userId: 42, username: "stewarmuhindo", text: "/start", enrollmentMap }), {
    username: "stewarmuhindo", membreId: 2, role: "hq",
  });
  assert.equal(canEnrollTelegramAccount({ chatId: -100, userId: 42, username: "stewarmuhindo", text: "/start", enrollmentMap }), null);
  assert.equal(canEnrollTelegramAccount({ chatId: 42, userId: 42, username: "stewarmuhindo", text: "bonjour", enrollmentMap }), null);
  assert.equal(canEnrollTelegramAccount({ chatId: 42, userId: 42, username: "inconnu", text: "/start", enrollmentMap }), null);
});

test("après enrôlement l’identité dépend des IDs Telegram et non du pseudo", () => {
  const binding = parseTelegramBinding(JSON.stringify({ telegramUserId: 42, chatId: 42, membreId: 2, role: "hq" }));
  assert.deepEqual(resolveTelegramBinding({ chatId: 42, userId: 42, bindings: [binding] }), binding);
  assert.equal(resolveTelegramBinding({ chatId: 42, userId: 43, bindings: [binding] }), null);
  assert.equal(resolveTelegramBinding({ chatId: -42, userId: 42, bindings: [binding] }), null);
  assert.equal(parseTelegramBinding('{"telegramUserId":"admin"}'), null);
});
