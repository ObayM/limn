'use client';
import React, { useRef, useState, useEffect, useLayoutEffect } from 'react';
import type { Attention } from '@/engine/runtime/SceneProvider';
import { ROLE_EVENT } from '@/engine/runtime/roleEvent';
import { resolveColor } from '@/engine/colors';
import { useLook } from '@/engine/look';
import { DOTS, LINE } from './flat/skin';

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

const MEASURED =
  'path, circle, ellipse, rect, line, polyline, polygon, text, image, [data-label-box]';

function drawnBoxes(target: Element) {
  return [target, ...target.querySelectorAll(MEASURED)]
    .filter(
      (e) => e.matches(MEASURED) && (e.matches('[data-label-box]') || !e.closest('foreignObject'))
    )
    .map((e) => e.getBoundingClientRect())
    .filter((b) => b.width || b.height);
}

export function Surround({
  id,
  svgRef,
}: {
  id: string;
  svgRef: React.RefObject<SVGSVGElement | null>;
}) {
  const ref = useRef<SVGRectElement>(null);
  const look = useLook();
  useLayoutEffect(() => {
    const rect = ref.current;
    const svg = svgRef.current;
    if (!rect || !svg) return;
    const found = svg.querySelectorAll(
      `[data-obj="${CSS.escape(id)}"], [data-group~="${CSS.escape(id)}"]`
    );
    const boxes = [...found].filter((t) => !t.hasAttribute('data-absent')).flatMap(drawnBoxes);
    const frame = svg.getBoundingClientRect();
    if (!frame.width || !boxes.length) return;
    const k = svg.viewBox.baseVal.width / frame.width;
    const left = (Math.min(...boxes.map((b) => b.left)) - frame.left) * k;
    const top = (Math.min(...boxes.map((b) => b.top)) - frame.top) * k;
    const right = (Math.max(...boxes.map((b) => b.right)) - frame.left) * k;
    const bottom = (Math.max(...boxes.map((b) => b.bottom)) - frame.top) * k;
    const pad = 8;
    rect.setAttribute('x', String(left - pad));
    rect.setAttribute('y', String(top - pad));
    rect.setAttribute('width', String(right - left + 2 * pad));
    rect.setAttribute('height', String(bottom - top + 2 * pad));
  });
  return (
    <rect
      ref={ref}
      rx={10}
      fill="none"
      stroke={resolveColor('warning')}
      strokeWidth={look ? LINE : 2.5}
      strokeLinecap={look ? 'round' : undefined}
      strokeDasharray={look ? DOTS : '6 5'}
      pointerEvents="none"
      className="animate-fade-in"
    />
  );
}
