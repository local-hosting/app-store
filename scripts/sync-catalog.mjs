import { readFile, writeFile } from "node:fs/promises";

const catalogPath = new URL("../catalog/apps.json", import.meta.url);
const sitemapUrl = "https://www.opensourcealternatives.to/sitemap.xml";

function decodeHtml(value = "") {
  return value
    .replaceAll("&amp;", "&")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">");
}

function displayName(slug) {
  const acronyms = new Map([
    ["erpnext", "ERPNext"],
    ["immich", "Immich"],
    ["n8n", "n8n"],
    ["pixelfed", "Pixelfed"],
    ["piwigo", "Piwigo"],
    ["rocketchat", "Rocket.Chat"],
    ["supabase", "Supabase"],
    ["turso", "Turso"],
  ]);
  if (acronyms.has(slug)) return acronyms.get(slug);
  return slug
    .split("-")
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(" ");
}

function metaContent(html, property) {
  const patterns = [
    new RegExp(`<meta[^>]+(?:property|name)="${property}"[^>]+content="([^"]*)"`, "i"),
    new RegExp(`<meta[^>]+content="([^"]*)"[^>]+(?:property|name)="${property}"`, "i"),
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match) return decodeHtml(match[1]);
  }
  return "";
}

function accentFor(slug) {
  let hash = 0;
  for (const character of slug) hash = ((hash << 5) - hash + character.charCodeAt(0)) | 0;
  const hue = Math.abs(hash) % 360;
  return `hsl(${hue} 55% 48%)`;
}

async function fetchText(url) {
  const response = await fetch(url, { headers: { "user-agent": "local-hosting-app-store/1.0" } });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.text();
}

async function readItem(url, slug) {
  try {
    const html = await fetchText(url);
    const title = metaContent(html, "og:title");
    const description = metaContent(html, "og:description");
    const name = title
      ? title.replace(/\s+\|\s+Open Source Alternatives$/i, "").replace(/^Open Source Alternative:\s*/i, "")
      : displayName(slug);
    return {
      name,
      description: description || `Open-source software for ${displayName(slug)}-style workflows.`,
    };
  } catch {
    return {
      name: displayName(slug),
      description: `Open-source software listed in the Open Source Alternatives directory.`,
    };
  }
}

async function main() {
  const existing = JSON.parse(await readFile(catalogPath, "utf8"));
  const sitemap = await fetchText(sitemapUrl);
  const slugs = [...sitemap.matchAll(/<loc>https:\/\/www\.opensourcealternatives\.to\/item\/([^<]+)<\/loc>/g)]
    .map((match) => match[1])
    .slice(0, 100);

  const existingBySlug = new Map(existing.map((app) => [app.slug, app]));
  const entries = [...existing];
  const included = new Set(existing.map((app) => app.slug));
  for (let index = 0; index < slugs.length; index += 8) {
    const batch = slugs.slice(index, index + 8);
    const batchEntries = await Promise.all(batch.map(async (slug) => {
      const current = existingBySlug.get(slug);
      if (current) return included.has(slug) ? null : current;
      const sourceUrl = `https://www.opensourcealternatives.to/item/${slug}`;
      const details = await readItem(sourceUrl, slug);
      return {
        slug,
        name: details.name,
        tagline: details.description,
        description: details.description,
        category: "Open Source",
        icon: details.name.slice(0, 1).toUpperCase(),
        accent: accentFor(slug),
        ports: [],
        volumes: [],
        tags: [slug.replaceAll("-", " "), "open source", "self-hosted"],
        install: {
          mode: "guide",
          runtime: "Official setup guide",
          url: sourceUrl,
        },
        sourceUrl,
      };
    }));
    for (const entry of batchEntries) {
      if (entry && !included.has(entry.slug)) {
        entries.push(entry);
        included.add(entry.slug);
      }
    }
  }

  await writeFile(catalogPath, `${JSON.stringify(entries, null, 2)}\n`);
  console.log(`Synced ${entries.length} catalog entries from the top 100 directory sitemap items.`);
}

await main();
