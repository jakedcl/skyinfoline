/** Reference-page links historically trim keys; filter/index URLs do not. */
export function atlasSlugFromKey(key: string, mode: "preserve" | "trim" = "preserve") {
  return (mode === "trim" ? key.trim() : key).replace(/\s+/g, "-");
}

export function atlasKeyFromSlug(slug: string) {
  return slug.replace(/-/g, " ");
}
