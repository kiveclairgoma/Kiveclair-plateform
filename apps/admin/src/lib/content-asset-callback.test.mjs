import test from "node:test";
import assert from "node:assert/strict";
import { parseContentAssetReadyPayload } from "./content-asset-callback.ts";

const validPayload = {
  eventType: "content.asset.ready.v1",
  eventVersion: 1,
  resource: { type: "socialDraft", id: 42, version: 3 },
  asset: {
    type: "image",
    url: "https://cdn.kiveclair.org/content/42-v3.webp",
    altText: "Illustration Kiveclair sur l’IA utile à Goma",
    credit: "Kiveclair / Flux",
  },
};

test("le callback content_asset accepte une image HTTPS typée", () => {
  assert.deepEqual(parseContentAssetReadyPayload(validPayload), validPayload);
});

test("le callback content_asset refuse HTTP, les types inconnus et l’alt vide", () => {
  assert.equal(parseContentAssetReadyPayload({ ...validPayload, asset: { ...validPayload.asset, url: "http://cdn.test/image.png" } }), null);
  assert.equal(parseContentAssetReadyPayload({ ...validPayload, asset: { ...validPayload.asset, type: "document" } }), null);
  assert.equal(parseContentAssetReadyPayload({ ...validPayload, asset: { ...validPayload.asset, altText: "" } }), null);
});
