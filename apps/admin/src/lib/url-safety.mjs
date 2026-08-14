import ipaddr from "ipaddr.js";

const SPECIAL_IPV6_CIDRS = [
  "fec0::/10",      // deprecated site-local
  "3ffe::/16",      // deprecated 6bone/documentation transition space
  "64:ff9b::/96",   // NAT64 well-known prefix
  "64:ff9b:1::/48", // NAT64 local-use prefix
].map((value) => ipaddr.parseCIDR(value));

function parseAddress(value) {
  const normalized = String(value ?? "").replace(/^\[|\]$/g, "").trim();
  try {
    return ipaddr.parse(normalized);
  } catch {
    return null;
  }
}

/**
 * Refuse everything that is not a globally routable unicast address.
 * ipaddr.js carries the IANA special-use ranges; mapped IPv4 addresses are
 * reduced to IPv4 before the range decision so ::ffff:127.0.0.1 cannot pass.
 */
export function isBlockedAddress(address) {
  let parsed = parseAddress(address);
  if (!parsed) return true;
  if (parsed.kind() === "ipv6" && parsed.isIPv4MappedAddress()) parsed = parsed.toIPv4Address();
  if (parsed.kind() === "ipv6" && SPECIAL_IPV6_CIDRS.some((cidr) => parsed.match(cidr))) return true;
  return parsed.range() !== "unicast";
}

export function assertResolvedAddressesPublic(addresses) {
  if (!Array.isArray(addresses) || addresses.length === 0 || addresses.some((entry) => isBlockedAddress(entry?.address))) {
    throw new Error("READ_URL_PRIVATE_HOST");
  }
}
