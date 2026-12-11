'use client';
import { useMemo, useState } from 'react';
import RichText from '../RichText';
import { useT } from '@/components/i18n/LocaleProvider';
import { hashStr, seededShuffle } from './shuffle';
import { useTokenDrag, DragGhost } from './dnd';
import { resolveColor } from '@/engine/colors';
import {
  chipsLeft,
  isPlaceComplete,
  pinResult,
  placeChips,
  placeScore,
  placeSlots,
  placeWhys,
  putChip,
  spotCentre,
  takeChip,
} from '@/engine/checks/place';
import { layoutPlaced } from '@/engine/runtime/place';

const DOT_R = 7;
const HIT_R = 18;
const MAX_PILL = 200;
const SLOT_H = 96;
const CHAR_W = 7.2;
const PILL_PAD = 28;
const LINE_H = 18;

const PILL = {
  placed: 'border-primary-500 bg-card text-neutral-900',
  right: 'border-success-500 bg-success-50 text-success-700',
  wrong: 'border-danger-600 bg-danger-50 text-danger-700',
};

const JUSTIFY = { start: 'flex-start', center: 'center', end: 'flex-end' };

const onEnter = (fn) => (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  e.preventDefault();
  fn();
};

function pillSize(texts, maxW) {
  const widths = texts.map((text) => text.length * CHAR_W + PILL_PAD);
  const lines = widths.reduce((n, w) => n + Math.ceil(w / maxW), 0);
  return { w: Math.min(maxW, Math.max(...widths)), h: 8 + lines * LINE_H };
}

export function usePlace(slide, value, checked, onChange) {
  const ex = slide.exercise?.kind === 'place' ? slide.exercise : null;
  const [pick, setPick] = useState(null);
  const picked = pick?.slideId === slide.id && !checked ? pick.chip : null;
  const choose = (chip) => setPick(chip == null ? null : { slideId: slide.id, chip });
  const put = (spot, chip) => {
    if (checked) return;
    onChange(putChip(ex, value, spot, chip));
    choose(null);
  };
  const { drag, sourceProps } = useTokenDrag((chip, key) => put(Number(key), chip));
  if (!ex) return null;
  const tapChip = (chip) => !checked && choose(picked === chip ? null : chip);
  const tapSpot = (spot) => {
    if (checked) return;
    if (picked != null) return put(spot, picked);
    const held = placeSlots(ex, value)[spot];
    if (held == null) return;
    onChange(takeChip(ex, value, spot));
    choose(held);
  };
  return { ex, value, checked, picked, drag, sourceProps, tapChip, tapSpot };
}

function PlacedName({ text, right, state, revealed }) {
  const fix = state === 'wrong' && revealed;
  return (
    <span
      dir="auto"
      className={`inline-flex max-w-full flex-col items-center rounded-[14px] border-[1.5px] px-3 py-[3px] text-center text-[13px] leading-[18px] ${PILL[state]}`}
    >
      {fix && (
        <s className="text-[11px] leading-[15px] opacity-80">
          <RichText>{text}</RichText>
        </s>
      )}
      <span className={fix ? 'text-success-700' : undefined}>
        <RichText>{fix ? right : text}</RichText>
      </span>
    </span>
  );
}

function spotsInPixels(ex, cx) {
  return ex.pins.map((pin) => {
    const [sx, sy] = spotCentre(pin);
    const spot = { x: cx.toX(sx), y: cx.toY(sy) };
    if (pin.w === undefined) return spot;
    const x = cx.toX(pin.x);
    const y = cx.toY(pin.y + pin.h);
    return { ...spot, region: { x, y, w: cx.toX(pin.x + pin.w) - x, h: cx.toY(pin.y) - y } };
  });
}

export function PlaceLayer({ place, cx, revealed }) {
  const t = useT();
  const { ex, value, checked, picked, sourceProps, tapSpot } = place;
  const slots = placeSlots(ex, value);
  const open = picked != null;
  const primary = resolveColor('primary');
  const maxW = Math.min(MAX_PILL, cx.W * 0.5);
  const spots = spotsInPixels(ex, cx);
  const states = ex.pins.map((_, i) => (checked ? pinResult(ex, value, i) : 'placed'));
  const sizes = slots.map((held, i) =>
    held == null
      ? null
      : pillSize(states[i] === 'wrong' && revealed ? [held, ex.pins[i].text] : [held], maxW)
  );
  const labels = layoutPlaced(spots, sizes, { w: cx.W, h: cx.H });
  const tintOf = (i) =>
    states[i] === 'placed' ? primary : resolveColor(states[i] === 'right' ? 'success' : 'danger');

  const spotProps = (i) => ({
    role: 'button',
    tabIndex: checked ? -1 : 0,
    'aria-label': slots[i]
      ? t('exercise.placeSpotHolds', { n: i + 1, name: slots[i] })
      : t('exercise.placeSpot', { n: i + 1 }),
    'aria-disabled': checked || undefined,
    'data-spot': i,
    'data-drop-key': String(i),
    onClick: () => tapSpot(i),
    onKeyDown: onEnter(() => tapSpot(i)),
    style: { cursor: checked ? 'default' : 'pointer', outline: 'none' },
  });

  return (
    <g data-place-layer>
      {labels.map(
        (label, i) =>
          label?.leader && (
            <line
              key={`leader-${i}`}
              x1={label.leader[0]}
              y1={label.leader[1]}
              x2={label.leader[2]}
              y2={label.leader[3]}
              stroke={tintOf(i)}
              strokeWidth={1.5}
              pointerEvents="none"
            />
          )
      )}
      {spots.map((spot, i) => {
        const held = slots[i] != null;
        if (spot.region) {
          const r = spot.region;
          return (
            <rect
              key={`spot-${i}`}
              {...spotProps(i)}
              x={r.x + 2}
              y={r.y + 2}
              width={Math.max(0, r.w - 4)}
              height={Math.max(0, r.h - 4)}
              rx={6}
              fill={held ? tintOf(i) : primary}
              fillOpacity={held ? 0.1 : open ? 0.08 : 0}
              stroke={held ? 'none' : primary}
              strokeWidth={1.5}
              strokeDasharray={held || open ? undefined : '5 4'}
            />
          );
        }
        return (
          <g key={`spot-${i}`} {...spotProps(i)}>
            <circle cx={spot.x} cy={spot.y} r={HIT_R} fill="transparent" />
            {open && !held && (
              <circle cx={spot.x} cy={spot.y} r={DOT_R + 6} fill={primary} fillOpacity={0.14} />
            )}
            <circle
              cx={spot.x}
              cy={spot.y}
              r={DOT_R}
              fill={held ? tintOf(i) : 'var(--color-card)'}
              stroke={tintOf(i)}
              strokeWidth={2}
            />
          </g>
        );
      })}
      {labels.map((label, i) => {
        if (!label) return null;
        const { box, anchor, scale } = label;
        const x =
          anchor === 'start' ? box.x : anchor === 'end' ? box.x + box.w - maxW : box.x + box.w / 2 - maxW / 2;
        return (
          <foreignObject
            key={`label-${i}`}
            x={x}
            y={box.y + box.h / 2 - SLOT_H / 2}
            width={maxW}
            height={SLOT_H}
            pointerEvents="none"
            style={{ overflow: 'visible' }}
          >
            <div
              className="flex h-full items-center"
              style={{ justifyContent: JUSTIFY[anchor], pointerEvents: 'none' }}
            >
              <span
                {...(checked ? {} : sourceProps(slots[i]))}
                data-drop-key={String(i)}
                data-placed={i}
                onClick={() => tapSpot(i)}
                className="inline-block max-w-full"
                style={{
                  ...(scale && { transform: `scale(${scale})` }),
                  pointerEvents: 'auto',
                  cursor: checked ? 'default' : 'pointer',
                  touchAction: 'none',
                }}
              >
                <PlacedName
                  text={slots[i]}
                  right={ex.pins[i].text}
                  state={states[i]}
                  revealed={revealed}
                />
              </span>
            </div>
          </foreignObject>
        );
      })}
    </g>
  );
}

export default function PlaceExercise({ slide, value, checked, place, revealAnswer = true }) {
  const t = useT();
  const ex = slide.exercise;
  const order = useMemo(
    () => seededShuffle(placeChips(ex), hashStr(ex.pins.map((p) => p.text).join('|'))),
    [ex]
  );
  const left = chipsLeft(ex, value);
  const tray = order.filter((chip) => left.includes(chip));
  const score = placeScore(ex, value);
  const whys = checked ? placeWhys(ex, value) : [];
  const picked = place?.picked ?? null;

  return (
    <div className="flex flex-col">
      <RichText className="read scroll-quiet mb-4 block font-semibold leading-[calc(1.75*var(--lead))] text-neutral-900">
        {ex.prompt}
      </RichText>

      {!checked && (
        <div
          role="group"
          aria-label={t('exercise.placeNames')}
          className="flex flex-wrap gap-2"
        >
          {tray.map((chip) => (
            <button
              key={chip}
              {...(place ? place.sourceProps(chip) : {})}
              onClick={() => place?.tapChip(chip)}
              aria-pressed={picked === chip}
              data-chip={chip}
              className={`read-md min-h-11 max-w-full rounded-full border-[1.5px] px-4 leading-normal text-neutral-900 transition-colors ${
                picked === chip
                  ? 'border-primary-500 bg-primary-50 ring-4 ring-primary-500/20'
                  : 'border-neutral-300 bg-card hover:border-primary-300'
              }`}
            >
              <RichText className="scroll-quiet block">{chip}</RichText>
            </button>
          ))}
        </div>
      )}

      {!checked && (
        <p className="read-sm mt-3 text-neutral-500">
          {picked != null
            ? t('exercise.placePicked', { name: picked })
            : isPlaceComplete(ex, value)
              ? t('exercise.placeDone')
              : t('exercise.placeHelp')}
        </p>
      )}

      {place?.drag && (
        <DragGhost x={place.drag.x} y={place.drag.y}>
          <span className="read-md inline-flex items-center rounded-full border-[1.5px] border-primary-500 bg-card px-4 py-2 leading-normal text-neutral-900">
            <RichText>{place.drag.id}</RichText>
          </span>
        </DragGhost>
      )}

      {checked && (
        <p className="text-sm font-medium text-neutral-500">
          {t('exercise.placeScore', { right: score.right, total: score.total })}
        </p>
      )}

      {whys.map((why, i) => (
        <RichText key={i} className="read-md mt-2 block text-danger-600">
          {why}
        </RichText>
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
