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

export function attentionOf(
  obj: { id?: string; role?: string },
  attention: Attention,
  hoveredRole: string | null
): 'indicate' | 'dim' | undefined {
  const id = baseId(obj.id);
  if (hoveredRole && obj.role === hoveredRole) return 'indicate';
  if (attention.indicate?.includes(id)) return 'indicate';
  if (attention.focus?.length && !attention.focus.includes(id)) return 'dim';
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
    const target = svgRef.current?.querySelector<SVGGraphicsElement>(
      `[data-obj="${CSS.escape(id)}"]`
    );
    if (!rect || !target || typeof target.getBBox !== 'function') return;
    const b = target.getBBox();
    const pad = 8;
    rect.setAttribute('x', String(b.x - pad));
    rect.setAttribute('y', String(b.y - pad));
    rect.setAttribute('width', String(b.width + 2 * pad));
    rect.setAttribute('height', String(b.height + 2 * pad));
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
