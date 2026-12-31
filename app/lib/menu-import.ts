import { lookup } from "node:dns/promises";
import https from "node:https";
import { isIP } from "node:net";
import { load } from "cheerio";
import ipaddr from "ipaddr.js";

const MAX_RESPONSE_BYTES = 1_000_000;
const MAX_MENU_ITEMS = 500;
const REQUEST_TIMEOUT_MS = 8_000;

export interface ImportedMenuItem {
  name: string;
  description: string | null;
  price: number;
}

function parsePrice(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0 ? Math.round(value * 100) / 100 : null;
  }
  if (typeof value !== "string") return null;

  const match = value.trim().match(/^\$?([0-9]+(?:\.[0-9]{1,2})?)$/);
  if (!match) return null;
  const price = Number(match[1]);
  return Number.isFinite(price) ? price : null;
}

function extractMenuItems(html: string): ImportedMenuItem[] {
  const $ = load(html);
  const items = new Map<string, ImportedMenuItem>();

  const visit = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (!value || typeof value !== "object") return;

    const record = value as Record<string, unknown>;
    const rawTypes = Array.isArray(record["@type"]) ? record["@type"] : [record["@type"]];
    const types = rawTypes
      .filter((type): type is string => typeof type === "string")
      .map((type) => type.split(/[\/#]/).pop()?.toLowerCase());

    if (types.includes("menuitem")) {
      const name = typeof record.name === "string" ? record.name.trim().slice(0, 160) : "";
      const offers = Array.isArray(record.offers) ? record.offers[0] : record.offers;
      const offer = offers && typeof offers === "object" ? offers as Record<string, unknown> : {};
      const specification = offer.priceSpecification && typeof offer.priceSpecification === "object"
        ? offer.priceSpecification as Record<string, unknown>
        : {};
      const currency = offer.priceCurrency ?? specification.priceCurrency;
      const price = currency && currency !== "USD"
        ? null
        : parsePrice(offer.price ?? offer.lowPrice ?? specification.price ?? record.price);

      if (name && price !== null && !items.has(name.toLocaleLowerCase())) {
        items.set(name.toLocaleLowerCase(), {
          name,
          description: typeof record.description === "string"
            ? record.description.trim().slice(0, 1000) || null
            : null,
          price,
        });
      }
    }

    Object.values(record).forEach(visit);
  };

  $("script[type='application/ld+json']").each((_, script) => {
    try {
      visit(JSON.parse($(script).text()));
    } catch {
      // Ignore malformed structured-data blocks and continue with other blocks.
    }
  });

  return Array.from(items.values()).slice(0, MAX_MENU_ITEMS);
}

function extractSquarespaceMenuItems(html: string): ImportedMenuItem[] {
  const $ = load(html);
  const items = new Map<string, ImportedMenuItem>();

  $(".menu-section").each((_, section) => {
    const category = $(section).find(".menu-section-title").first().text().trim();
    $(section).find(".menu-item").each((__, menuItem) => {
      const item = $(menuItem);
      const name = item.find(".menu-item-title").first().text().trim().slice(0, 160);
      const priceText = item.find(".menu-item-price-top, .menu-item-price-bottom").first().text().trim();
      const price = parsePrice(priceText.replace(/,/g, ""));
      if (!name || price === null || items.has(name.toLocaleLowerCase())) return;

      const description = item.find(".menu-item-description").first().text().trim();
      const descriptionParts = [category, description].filter(Boolean);
      items.set(name.toLocaleLowerCase(), {
        name,
        description: descriptionParts.join(". ").slice(0, 1000) || null,
        price,
      });
    });
  });

  return Array.from(items.values()).slice(0, MAX_MENU_ITEMS);
}

function extractToastMenuItems(value: unknown): ImportedMenuItem[] {
  if (!value || typeof value !== "object" || !("categories" in value)) return [];

  const categories = (value as { categories?: unknown }).categories;
  if (!Array.isArray(categories)) return [];

  const items = new Map<string, ImportedMenuItem>();
  for (const rawCategory of categories) {
    if (!rawCategory || typeof rawCategory !== "object") continue;
    const category = rawCategory as { name?: unknown; items?: unknown };
    const categoryName = typeof category.name === "string" ? category.name.trim() : "";
    if (!Array.isArray(category.items)) continue;

    for (const rawItem of category.items) {
      if (!rawItem || typeof rawItem !== "object") continue;
      const item = rawItem as {
        name?: unknown;
        description?: unknown;
        price?: unknown;
        priceFrom?: unknown;
      };
      const name = typeof item.name === "string" ? item.name.trim().slice(0, 160) : "";
      const price = parsePrice(item.price);
      if (!name || price === null || items.has(name.toLocaleLowerCase())) continue;

      const descriptionParts = [
        categoryName,
        item.priceFrom === true ? `Starting at $${price.toFixed(2)}` : "",
        typeof item.description === "string" ? item.description.trim() : "",
      ].filter(Boolean);
      items.set(name.toLocaleLowerCase(), {
        name,
        description: descriptionParts.join(". ").slice(0, 1000) || null,
        price,
      });
    }
  }

  return Array.from(items.values()).slice(0, MAX_MENU_ITEMS);
}

async function fetchPublicResource(url: URL, acceptedContentTypes: string[]): Promise<string> {
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    isIP(url.hostname) ||
    url.hostname === "localhost" ||
    url.hostname.endsWith(".localhost") ||
    url.hostname.endsWith(".local")
  ) {
    throw new Error("Official menu URL must be a public HTTPS address");
  }

  const addresses = await lookup(url.hostname, { all: true, verbatim: true });
  if (addresses.length === 0 || addresses.some(({ address }) => ipaddr.parse(address).range() !== "unicast")) {
    throw new Error("Official menu URL must resolve to a public address");
  }

  const pinnedLookup = ((
    _hostname: string,
    options: { family?: number; all?: boolean },
    callback: (error: NodeJS.ErrnoException | null, address: string | Array<{ address: string; family: number }>, family?: number) => void
  ) => {
    const address = addresses.find((candidate) => !options.family || candidate.family === options.family);
    if (!address) {
      callback(Object.assign(new Error("No address for requested IP family"), { code: "ENOTFOUND" }), "");
      return;
    }
    if (options.all) {
      callback(null, addresses);
    } else {
      callback(null, address.address, address.family);
    }
  }) as unknown as NonNullable<https.RequestOptions["lookup"]>;

  return new Promise((resolve, reject) => {
    const request = https.request(url, {
      method: "GET",
      headers: {
        Accept: acceptedContentTypes.join(", "),
        "User-Agent": "Mozilla/5.0 (compatible; FalconOrderingMenuImport/1.0)",
      },
      lookup: pinnedLookup,
      timeout: REQUEST_TIMEOUT_MS,
    }, (response) => {
      const contentType = response.headers["content-type"] || "";
      const contentLength = Number(response.headers["content-length"] || 0);
      if (
        response.statusCode !== 200 ||
        !acceptedContentTypes.some((acceptedType) => contentType.includes(acceptedType)) ||
        contentLength > MAX_RESPONSE_BYTES
      ) {
        response.destroy();
        reject(new Error("Official menu resource could not be read"));
        return;
      }

      const chunks: Buffer[] = [];
      let totalBytes = 0;
      response.on("data", (chunk: Buffer) => {
        totalBytes += chunk.length;
        if (totalBytes > MAX_RESPONSE_BYTES) {
          response.destroy(new Error("Official menu page is too large to import"));
          return;
        }
        chunks.push(chunk);
      });
      response.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      response.on("error", reject);
    });

    request.on("timeout", () => request.destroy(new Error("Official menu request timed out")));
    request.on("error", reject);
    request.end();
  });
}

export async function fetchMenuItemsFromUrl(menuUrl: string) {
  const url = new URL(menuUrl);
  const html = await fetchPublicResource(url, ["text/html", "application/ld+json"]);
  const $ = load(html);
  const toastLocation = $("html").attr("data-location");

  if (toastLocation && /^[a-z0-9-]{1,80}$/i.test(toastLocation)) {
    const toastMenuUrl = new URL("/api/toast/oo/menu", url.origin);
    toastMenuUrl.searchParams.set("location", toastLocation);
    try {
      const toastData = await fetchPublicResource(toastMenuUrl, ["application/json"]);
      const toastItems = extractToastMenuItems(JSON.parse(toastData));
      if (toastItems.length > 0) return toastItems;
    } catch {
      // Use Schema.org data below when the page does not expose a compatible Toast menu.
    }
  }

  const squarespaceItems = extractSquarespaceMenuItems(html);
  return squarespaceItems.length > 0 ? squarespaceItems : extractMenuItems(html);
}