'use client';
import { CheckCircle2, XCircle, Crosshair } from 'lucide-react';
import RichText from '../RichText';
import { useT } from '@/components/i18n/LocaleProvider';
import { useSceneText } from '@/engine/artex/context';
import { resolveColor, LABEL_HALO } from '@/engine/colors';
import { tracePath } from '@/engine/checks/hotspot';

export function PathLayer({ path, reached, cx }) {
  const sceneText = useSceneText();
  const primary = resolveColor('primary');
  return (
    <g data-path-layer pointerEvents="none">
      {path.slice(0, reached).map((b, i) => {
        const x = cx.toX(b.x);
        const y = cx.toY(b.y + b.h);
        return (
          <g key={i} data-path-step={i}>
            <rect
              x={x}
              y={y}
              width={cx.toX(b.x + b.w) - x}
              height={cx.toY(b.y) - y}
              rx={6}
              fill={primary}
              fillOpacity={0.08}
              stroke={primary}
              strokeWidth={1.5}
            />
            <circle cx={x} cy={y} r={10} fill={primary} stroke={LABEL_HALO} strokeWidth={2.5} />
            <text
              x={x}
              y={y}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={12}
              fontWeight={600}
              fill={LABEL_HALO}
            >
              {sceneText(String(i + 1))}
            </text>
          </g>
        );
      })}
    </g>
  );
}

function PathStatus({ ex, value, t }) {
  const trace = tracePath(ex.path, value);
  if (trace.done)
    return (
      <div className="flex items-center gap-2 text-sm font-medium text-neutral-800">
        <CheckCircle2 className="w-5 h-5 shrink-0 text-success-500" />
        {t(trace.misses ? 'exercise.pathMissed' : 'exercise.pathClean')}
      </div>
    );
  if (!trace.lastMissed)
    return (
      <div className="flex items-center gap-2 text-sm text-neutral-500">
        <Crosshair className="w-4 h-4 shrink-0" />
        {t(trace.reached ? 'exercise.pathNext' : 'exercise.pathStart')}
      </div>
    );
  return (
    <div className="flex items-center gap-2 text-sm font-medium text-danger-600">
      <XCircle className="w-5 h-5 shrink-0" />
      {ex.miss || t('exercise.notQuite')}
    </div>
  );
}

export default function HotspotExercise({ slide, value, checked, correct, revealAnswer = true }) {
  const t = useT();
  const ex = slide.exercise;
  const tapped = Array.isArray(value);

  if (ex.path)
    return (
      <div className="flex flex-col">
        <RichText className="read scroll-quiet mb-4 block font-semibold leading-[calc(1.75*var(--lead))] text-neutral-900">
          {ex.prompt}
        </RichText>
        <PathStatus ex={ex} value={value} t={t} />
        {checked && revealAnswer && ex.explanation && (
          <RichText
            className="read-md mt-3.5 block rounded-xl bg-neutral-50 px-5 py-4 text-neutral-800"
            fullFractions
          >
            {ex.explanation}
          </RichText>
        )}
      </div>
    );

  return (
    <div className="flex flex-col">
      <RichText className="read scroll-quiet mb-4 block font-semibold leading-[calc(1.75*var(--lead))] text-neutral-900">
        {ex.prompt}
      </RichText>

      {!checked && (
        <div className="flex items-center gap-2 text-sm text-neutral-500">
          <Crosshair className="w-4 h-4 shrink-0" />
          {t(tapped ? 'exercise.hotspotMarked' : 'exercise.hotspotPrompt')}
        </div>
      )}

      {checked &&
        (correct ? (
          <div className="flex items-center gap-2 text-sm font-medium text-success-700">
            <CheckCircle2 className="w-5 h-5 shrink-0" /> {t('exercise.onTarget')}
          </div>
        ) : (
          <div className="flex items-center gap-2 text-sm font-medium text-danger-600">
            <XCircle className="w-5 h-5 shrink-0" />
            {ex.miss || t('exercise.notQuite')}
          </div>
        ))}

      {checked && revealAnswer && ex.explanation && (
        <RichText
          className="read-md mt-3.5 block rounded-xl bg-neutral-50 px-5 py-4 text-neutral-800"
          fullFractions
        >
          {ex.explanation}
        </RichText>
      )}
    </div>
  );
}
