export type Leaf = Record<string, any>;

export function leaves(objects: Leaf[]): Leaf[] {
  return objects.flatMap((o) => (o.type === 'repeat' ? leaves(o.body) : [o]));
}

export function groupIds(objects: Leaf[]): string[] {
  return [...new Set(leaves(objects).flatMap((o) => o.group ?? []))];
}

export function reused(objects: Leaf[]): Leaf | undefined {
  const seen = new Set<string>();
  for (const o of objects) {
    const inner = o.type === 'repeat' ? reused(o.body) : undefined;
    if (inner) return inner;
    if (o.id === undefined) continue;
    if (seen.has(o.id)) return o;
    seen.add(o.id);
  }
  return undefined;
}
