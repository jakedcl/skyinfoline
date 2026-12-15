import type { BuildingPhoto } from "./types";

function tidyCreator(raw: string) {
  return raw
    .replace(/^w:User:/i, "")
    .replace(/^User:/i, "")
    .replace(/\s+derivative work:.*$/i, "")
    .replace(/\s+-\s+Original description below\.?/i, "")
    .split(/[,(]/)[0]
    ?.trim() ?? raw;
}

/** Short credit line for display under a photo; full caption stays in data for Sources. */
export function photoAttribution(photo: BuildingPhoto) {
  const tax = /Municipal Archives|1940s Tax Photographs/i.test(photo.credit ?? "");
  if (tax) {
    return {
      author: photo.credit,
      license: null as string | null,
      licenseUrl: null as string | null,
      sourceUrl: photo.url,
      processing: photo.changes,
    };
  }

  let author = photo.creator ? tidyCreator(photo.creator) : "";
  if (!author || author.length > 72) {
    author = photo.title || "Photographer";
  }
  if (photo.credit === "Wikimedia Commons" && author === photo.title) {
    author = `${author} · Wikimedia Commons`;
  } else if (photo.credit && photo.credit !== "Wikimedia Commons") {
    author = `${author} · ${photo.credit}`;
  } else if (photo.credit === "Wikimedia Commons") {
    author = `${author} · Wikimedia Commons`;
  }

  return {
    author,
    license: photo.rights,
    licenseUrl: photo.license_url,
    sourceUrl: photo.url,
    processing: photo.changes,
  };
}