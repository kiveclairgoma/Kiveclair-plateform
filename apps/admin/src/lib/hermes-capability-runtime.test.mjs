import assert from "node:assert/strict";
import test from "node:test";
import { assertResolvedAddressesPublic, isBlockedAddress } from "./url-safety.mjs";

test("la politique SSRF bloque les plages privées, réservées et les IPv4 mappées encodées", () => {
  assert.equal(isBlockedAddress("127.0.0.1"), true);
  assert.equal(isBlockedAddress("169.254.169.254"), true);
  assert.equal(isBlockedAddress("::ffff:7f00:1"), true);
  assert.equal(isBlockedAddress("::ffff:c000:0201"), true);
  assert.equal(isBlockedAddress("::ffff:0808:0808"), false);
  assert.equal(isBlockedAddress("fe80::1"), true);
  assert.equal(isBlockedAddress("ff02::1"), true);
  assert.equal(isBlockedAddress("2001:db8::1"), true);
  assert.equal(isBlockedAddress("2001:4860:4860::8888"), false);
});

test("une seule adresse DNS privée suffit à refuser la réponse", () => {
  assert.throws(
    () => assertResolvedAddressesPublic([{ address: "93.184.216.34" }, { address: "10.0.0.1" }]),
    /READ_URL_PRIVATE_HOST/,
  );
  assert.doesNotThrow(() => assertResolvedAddressesPublic([{ address: "93.184.216.34" }]));
});
