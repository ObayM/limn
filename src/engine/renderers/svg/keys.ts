export function objectKeys(objects: readonly { id?: string }[]): string[] {
  const seen = new Map<string, number>();
  return objects.map((o, i) => {
    if (!o.id) return String(i);
    const n = seen.get(o.id) ?? 0;
    seen.set(o.id, n + 1);
    return n ? `${o.id}~${n}` : o.id;
  });
}
