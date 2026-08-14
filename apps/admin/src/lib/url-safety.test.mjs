import assert from "node:assert/strict";
import test from "node:test";
import { assertResolvedAddressesPublic, isBlockedAddress } from "./url-safety.mjs";

test("la politique SSRF bloque les plages privées, spéciales et réservées", () => {
  for (const address of [
    "0.0.0.0", "10.0.0.1", "100.64.0.1", "127.0.0.1", "169.254.169.254",
    "172.16.0.1", "192.0.0.1", "192.0.0.9", "192.0.0.170", "192.0.2.1",
    "192.88.99.1", "192.168.1.1", "198.18.0.1", "198.51.100.1", "203.0.113.1",
    "224.0.0.1", "240.0.0.1", "::ffff:7f00:1", "fc00::1", "fe80::1", "ff02::1",
    "2001:db8::1", "2001:0::1", "2001:2::1", "2001:10::1", "2001:20::1", "2001:1::1",
    "2001:3::1", "2001:4::1", "2002::1", "3ffe::1", "fec0::1", "64:ff9b::1",
  ]) assert.equal(isBlockedAddress(address), true, address);
  for (const address of ["8.8.8.8", "2001:4860:4860::8888"]) assert.equal(isBlockedAddress(address), false, address);
});

test("une seule adresse DNS privée suffit à refuser la réponse", () => {
  assert.throws(() => assertResolvedAddressesPublic([{ address: "93.184.216.34" }, { address: "10.0.0.1" }]), /READ_URL_PRIVATE_HOST/);
  assert.doesNotThrow(() => assertResolvedAddressesPublic([{ address: "93.184.216.34" }]));
});
