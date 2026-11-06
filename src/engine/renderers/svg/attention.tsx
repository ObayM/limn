'use client';
import React, { useRef, useState, useEffect, useLayoutEffect } from 'react';
import type { Attention } from '@/engine/runtime/SceneProvider';
import { ROLE_EVENT } from '@/engine/runtime/roleEvent';
import { resolveColor } from '@/engine/colors';
import type { Scope } from '@/engine/ir/types';

export function useHoveredRole(svgRef: React.RefObject<SVGSVGElement | null>) {
  const [hoveredRole, setHoveredRole] = useState<string | null>(null);
  useEffect(() => {
    const onRole = (e: Event) => setHoveredRole((e as CustomEvent<string | null>).detail);
    const within = svgRef.current?.closest('[data-role-scope]') ?? document;
    within.addEventListener(ROLE_EVENT, onRole);
    return () => within.removeEventListener(ROLE_EVENT, onRole);
  }, [svgRef]);
  return hoveredRole;
}

const baseId = (id: string | undefined) => (id ?? '').split('#')[0];

export const groupAttr = (obj: { group?: string[] }) => obj.group?.join(' ');

export function attentionOf(
  obj: { id?: string; role?: string; group?: string[] },
  attention: Attention,
  hoveredRole: string | null
): 'indicate' | 'dim' | undefined {
  const names = [baseId(obj.id), ...(obj.group ?? [])];
  const named = (list: string[]) => list.some((n) => names.includes(n));
  if (hoveredRole && obj.role === hoveredRole) return 'indicate';
  if (attention.indicate && named(attention.indicate)) return 'indicate';
  if (attention.focus?.length && !named(attention.focus)) return 'dim';
  return undefined;
}

export function Surround({
  id,
  svgRef,
  scope,
}: {
  id: string;
  svgRef: React.RefObject<SVGSVGElement | null>;
  scope: Scope;
}) {
  const ref = useRef<SVGRectElement>(null);
  useLayoutEffect(() => {
    const rect = ref.current;
    const found = svgRef.current?.querySelectorAll<SVGGraphicsElement>(
      `[data-obj="${CSS.escape(id)}"], [data-group~="${CSS.escape(id)}"]`
    );
    const targets = [...(found ?? [])].filter(
      (t) => typeof t.getBBox === 'function' && !t.hasAttribute('data-absent')
    );
    if (!rect || !targets.length) return;
    const boxes = targets.map((t) => t.getBBox());
    const left = Math.min(...boxes.map((b) => b.x));
    const top = Math.min(...boxes.map((b) => b.y));
    const right = Math.max(...boxes.map((b) => b.x + b.width));
    const bottom = Math.max(...boxes.map((b) => b.y + b.height));
    const pad = 8;
    rect.setAttribute('x', String(left - pad));
    rect.setAttribute('y', String(top - pad));
    rect.setAttribute('width', String(right - left + 2 * pad));
    rect.setAttribute('height', String(bottom - top + 2 * pad));
  }, [id, svgRef, scope]);
  return (
    <rect
      ref={ref}
      rx={10}
      fill="none"
      stroke={resolveColor('warning')}
      strokeWidth={2.5}
      strokeDasharray="6 5"
      pointerEvents="none"
      className="animate-fade-in"
    />
  );
}
