export type Leaf = Record<string, any>;

export function leaves(objects: Leaf[]): Leaf[] {
  return objects.flatMap((o) => (o.type === 'repeat' ? leaves(o.body) : [o]));
}

export function groupIds(objects: Leaf[]): string[] {
  return [...new Set(leaves(objects).flatMap((o) => o.group ?? []))];
}
