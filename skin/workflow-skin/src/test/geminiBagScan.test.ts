import { afterEach, describe, expect, it, vi } from "vitest";
import { automaticRoasterFields, fillMissingBagFields, GEMINI_BAG_SCAN_URL, getGeminiBagKey, lookUpRoasterBag, publicRoasterUrl, readBagLabels, removeGeminiBagKey, saveGeminiBagKey } from "../api/geminiBagScan";

const apiKey = "AIza-example-bag-scan-unit-test";
const signal = new AbortController().signal;
const coffee = { roaster: "Pilot", name: "Ethiopia Halo", country: "Ethiopia" };
const website = "https://pilot.example/";
const product = "https://pilot.example/collections/coffee/products/ethiopia-halo";

function response(details: object, addresses: string[] = [], snakeCase = false) {
  return new Response(JSON.stringify({ candidates: [{
    content: { parts: [{ thought: true, text: "Ignored reasoning" }, { text: JSON.stringify(details) }] },
    ...(snakeCase
      ? { url_context_metadata: { url_metadata: addresses.map((retrieved_url) => ({ retrieved_url, url_retrieval_status: "URL_RETRIEVAL_STATUS_SUCCESS" })) } }
      : { urlContextMetadata: { urlMetadata: addresses.map((retrievedUrl) => ({ retrievedUrl, urlRetrievalStatus: "URL_RETRIEVAL_STATUS_SUCCESS" })) } })
  }] }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  removeGeminiBagKey();
});

describe("Gemini bag scans", () => {
  it("saves both standard and AQ authorization keys and rejects malformed input", () => {
    saveGeminiBagKey(apiKey);
    expect(getGeminiBagKey()).toBe(apiKey);
    const authKey = "AQ.example-auth-key_for-bag-scan";
    saveGeminiBagKey(`  ${authKey}  `);
    expect(getGeminiBagKey()).toBe(authKey);
    expect(() => saveGeminiBagKey("AQ.example auth key with spaces")).toThrow("Enter a valid Google AI Studio API key.");
    expect(getGeminiBagKey()).toBe(authKey);
  });

  it("sends front and back images in that order and validates saved values", async () => {
    const fetch = vi.fn().mockResolvedValue(response({
      fields: { roaster: " Pilot ", process: "unknown", roastDate: "2026-02-31", region: "Sidama" },
      frontLabelBox: [200, 220, 760, 820], printedUrl: "pilot.example"
    }));
    vi.stubGlobal("fetch", fetch);
    await expect(readBagLabels(apiKey, "data:image/jpeg;base64,YQ==", "data:image/jpeg;base64,Yg==", signal)).resolves.toEqual({
      fields: { roaster: "Pilot", region: "Sidama" }, frontLabelBox: [200, 220, 760, 820], roasterUrl: website
    });
    const [url, request] = fetch.mock.calls[0];
    expect(url).toBe(GEMINI_BAG_SCAN_URL);
    expect(request).toMatchObject({ headers: { "x-goog-api-key": apiKey }, credentials: "omit", redirect: "error" });
    const payload = JSON.parse(request.body);
    const images = payload.contents[0].parts.flatMap(({ inlineData }: { inlineData?: unknown }) => inlineData ? [inlineData] : []);
    expect(images).toEqual([{ mimeType: "image/jpeg", data: "YQ==" }, { mimeType: "image/jpeg", data: "Yg==" }]);
    expect(payload).not.toHaveProperty("tools");
  });

  it("follows an official product link and fills only verified missing fields", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(response({ productUrl: product }, [website]))
      .mockResolvedValueOnce(response({ exactMatch: true, sourceUrl: product, fields: {
        country: "Kenya", process: "Natural", roastDate: "2026-11-22", roastLevel: "Light"
      } }, [product], true));
    vi.stubGlobal("fetch", fetch);
    await expect(lookUpRoasterBag(apiKey, coffee, website, signal)).resolves.toEqual({
      fields: { process: "Natural", roastLevel: "Light" }, sourceUrl: product
    });
    expect(fetch).toHaveBeenCalledTimes(2);
    for (const [, request] of fetch.mock.calls) expect(JSON.parse(request.body).tools).toEqual([{ url_context: {} }]);
    expect(fillMissingBagFields({ ...coffee, process: "Washed" }, { process: "Natural", roastLevel: "Light" }))
      .toEqual({ ...coffee, process: "Washed", roastLevel: "Light" });
  });

  it("limits automatic lookup to missing critical or explicitly required details", async () => {
    const fullLabel = { ...coffee, bean: "Halo", process: "Natural" };
    expect(automaticRoasterFields(fullLabel, [])).toEqual([]);
    expect(automaticRoasterFields(fullLabel, ["region", "notes", "roastDate", "photo"])).toEqual(["region"]);
    expect(automaticRoasterFields({ ...fullLabel, process: "" }, [])).toEqual(["process"]);
    const fetch = vi.fn().mockResolvedValue(response({
      exactMatch: true, sourceUrl: product, fields: { process: "Natural", notes: "Peach" }
    }, [product]));
    vi.stubGlobal("fetch", fetch);
    await expect(lookUpRoasterBag(apiKey, coffee, product, signal, ["process"])).resolves.toEqual({
      fields: { process: "Natural" }, sourceUrl: product
    });
    const request = JSON.parse(fetch.mock.calls[0][1].body);
    expect(request.contents[0].parts[0].text).toContain(`roaster's website only: ["${product}"]`);
  });

  it("leaves details blank when Gemini has no verified retrieval or the product is on another domain", async () => {
    const foreignProduct = "https://another.example/products/ethiopia-halo";
    const fetch = vi.fn()
      .mockResolvedValueOnce(response({ exactMatch: true, sourceUrl: product, fields: { process: "Natural" } }))
      .mockResolvedValueOnce(response({ productUrl: foreignProduct }, [website]));
    vi.stubGlobal("fetch", fetch);
    await expect(lookUpRoasterBag(apiKey, coffee, product, signal)).resolves.toBeUndefined();
    await expect(lookUpRoasterBag(apiKey, coffee, website, signal)).resolves.toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(publicRoasterUrl("javascript:alert(1)")).toBeUndefined();
    expect(publicRoasterUrl("https://127.0.0.1/")).toBeUndefined();
    expect(publicRoasterUrl("https://pilot.example.evil.example@localhost/")).toBeUndefined();
  });

  it("reports quota errors without exposing the provider response or credentials", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(apiKey, { status: 429 })));
    await expect(readBagLabels(apiKey, "data:image/jpeg;base64,YQ==", "data:image/jpeg;base64,Yg==", signal))
      .rejects.toThrow("Your Gemini quota is currently exhausted.");
  });
});
