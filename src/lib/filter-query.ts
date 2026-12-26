// Encode the existing route-specific fields in insertion order; omit empty values.
export function encodeFilterQuery(fields: Record<string, string | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(fields)) {
    if (value) params.set(key, value);
  }
  return params.toString();
}
