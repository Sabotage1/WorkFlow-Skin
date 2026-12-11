export function isOnDecaidHost(hostname: string) {
  return ["localhost", "127.0.0.1", "[::1]", "::1"].includes(hostname.toLowerCase());
}

export function companionLink(address: string, skinId: string) {
  const host = address.trim();
  if (!/^[a-z\d.-]+$/i.test(host) || host === "0.0.0.0" || isOnDecaidHost(host)) return "";
  try {
    const url = new URL(`http://${host}:8080/api/v1/webui/skin-assets/${encodeURIComponent(skinId)}/companion.html`);
    return isOnDecaidHost(url.hostname) ? "" : url.href;
  } catch {
    return "";
  }
}
