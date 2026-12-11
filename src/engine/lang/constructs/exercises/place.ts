import type { Stmt, ExerciseCommon, PlaceMiss, PlacePin } from '../../ast';
import type { SceneIR } from '@/engine/ir/types';
import { CompileError } from '../../errors';
import { branchIR, cNum, suggest } from '../../emit/helpers';
import { partBox, partNames, partSpot, type Box, type SceneObjectLike } from '../../emit/parts';
import type { ParserCtx } from '../../parse/ctx';
import { parseCommonLine } from './common';

const MAX_PINS = 8;
const MAX_CHIP = 50;
const CARD_W = 360;
const CARD_H = 220;
const CARD_PAD = 16;
const FINGERTIP_PX = 32;
const PIN_FORM = 'pin "<name>" -> (x, y), or pin "<name>" -> <part id>';
const WORDS = ['ask', 'pin', 'decoy', 'miss', 'hint'];

type PinOut = { text: string; ln: number } & ({ x: number; y: number } | { part: string });
type Spot = { text: string; x: number; y: number; w?: number; h?: number };
type Pin = PinOut | Spot;

export function parsePlace(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'place');
  p.eat('LC');
  p.skipNL();
  const pins: PlacePin[] = [];
  const decoys: { text: string; ln: number }[] = [];
  const misses: PlaceMiss[] = [];
  const common: ExerciseCommon = { ask: '', hints: [] };
  while (!p.check('RC') && !p.check('EOF')) {
    if (parseCommonLine(p, common)) continue;
    const t = p.peek();
    if (p.at('pin')) {
      p.pos++;
      if (!p.check('STR'))
        throw new CompileError(`a pin starts with its name in quotes: ${PIN_FORM}`, t.line, t.col);
      const text = p.eatStr();
      if (!p.check('ARROW')) {
        const at = p.peek();
        throw new CompileError(
          `pin "${text}" needs -> before its spot: ${PIN_FORM}`,
          at.line,
          at.col
        );
      }
      p.pos++;
      const where = p.peek();
      pins.push({ text, at: p.parseExpr(), ln: where.line, col: where.col });
      p.endStmt();
    } else if (p.at('decoy')) {
      p.pos++;
      decoys.push({ text: p.eatStr(), ln: t.line });
      if (p.check('COMMA'))
        throw new CompileError('one decoy per line: decoy "..."', p.peek().line, p.peek().col);
      p.endStmt();
    } else if (p.at('miss')) {
      p.pos++;
      const e = p.parseExpr();
      if (e.k === 'str')
        throw new CompileError(
          'in a place, miss names the chip and the pin it was wrongly put on: miss "<chip placed>" -> "<pin it was put on>" "why". For one line of help on any wrong spot, write hint "..."',
          t.line,
          t.col
        );
      if (e.k !== 'arrow' || e.from.k !== 'str' || e.to.k !== 'str')
        throw new CompileError(
          'miss must be "<chip placed>" -> "<pin it was put on>" "why"',
          t.line,
          t.col
        );
      const miss: PlaceMiss = { chip: e.from.v, pin: e.to.v, why: p.eatStr(), ln: t.line };
      if (p.check('ARROW')) {
        p.pos++;
        const slide = p.eatStr();
        const retry = p.at('retry');
        if (retry) p.pos++;
        miss.onwrong = { slide, retry };
      }
      misses.push(miss);
      p.endStmt();
    } else {
      const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
      const hint = t.type === 'IDENT' ? suggest(t.raw, WORDS) : '';
      throw new CompileError(
        `unexpected ${what} in place${hint}. Use ask, pin, decoy, miss, hint and !; each name gets its spot with ${PIN_FORM}`,
        t.line,
        t.col
      );
    }
  }
  p.eat('RC');
  return { k: 'place', pins, decoys, misses, common, ln };
}

function pinOut(pin: PlacePin): PinOut {
  const { at, ln, text } = pin;
  if (at.k === 'id') return { text, ln, part: at.name };
  if (at.k === 'str')
    throw new CompileError(
      `pin "${text}" -> "${at.v}": a part id is written bare, pin "${text}" -> ${at.v}`,
      ln,
      pin.col
    );
  if (at.k !== 'tuple' || at.items.length !== 2)
    throw new CompileError(`pin "${text}" needs a spot: ${PIN_FORM}`, ln, pin.col);
  return { text, ln, x: cNum(at.items[0], {}, ln), y: cNum(at.items[1], {}, ln) };
}

export function emitPlace(s: Extract<Stmt, { k: 'place' }>) {
  if (!s.common.ask) throw new CompileError('place needs an ask "..."', s.ln);
  if (s.pins.length === 0)
    throw new CompileError(`place needs pins, one per name: ${PIN_FORM}`, s.ln);
  if (s.pins.length === 1)
    throw new CompileError(
      'one spot is a hotspot. Use hotspot { target ... }, or add a second pin',
      s.pins[0].ln
    );
  if (s.pins.length > MAX_PINS)
    throw new CompileError(
      `at most ${MAX_PINS} pins in one place, this one has ${s.pins.length}; split it into two exercises`,
      s.pins[MAX_PINS].ln
    );
  const names: string[] = [];
  for (const pin of s.pins) {
    if (!pin.text.trim()) throw new CompileError('a pin needs a name to place', pin.ln);
    if (pin.text.length > MAX_CHIP)
      throw new CompileError(
        `pin "${pin.text}" is ${pin.text.length} characters. Names are chips the learner places, keep each under ${MAX_CHIP}`,
        pin.ln
      );
    if (names.includes(pin.text))
      throw new CompileError(
        `two pins are named "${pin.text}". Each name goes on one spot, so tell them apart`,
        pin.ln
      );
    names.push(pin.text);
  }
  const decoys: string[] = [];
  for (const d of s.decoys) {
    if (names.includes(d.text))
      throw new CompileError(
        `decoy "${d.text}" is also a pin's name. A decoy is a name that belongs nowhere on the scene`,
        d.ln
      );
    if (decoys.includes(d.text)) throw new CompileError(`decoy "${d.text}" is listed twice`, d.ln);
    decoys.push(d.text);
  }
  const chips = [...names, ...decoys];
  const misses = s.misses.map((m) => {
    if (!chips.includes(m.chip))
      throw new CompileError(
        `miss "${m.chip}": that isn't a pin or decoy name${suggest(m.chip, chips)}`,
        m.ln
      );
    const pin = names.indexOf(m.pin);
    if (pin < 0 && decoys.includes(m.pin) && names.includes(m.chip))
      throw new CompileError(
        `miss "${m.chip}" -> "${m.pin}" is backwards: "${m.pin}" is a decoy and has no spot. Write the name that was put on the wrong spot first, then the pin whose spot it is: miss "${m.pin}" -> "${m.chip}" "why"`,
        m.ln
      );
    if (pin < 0)
      throw new CompileError(
        `miss -> "${m.pin}": the second name is the pin whose spot it was put on, and there's no pin "${m.pin}"${suggest(m.pin, names)}`,
        m.ln
      );
    if (m.chip === m.pin)
      throw new CompileError(`miss "${m.chip}" -> "${m.pin}" is the right spot, not a mistake`, m.ln);
    return {
      chip: m.chip,
      pin,
      why: m.why,
      ...(m.onwrong && { onwrong: branchIR(m.onwrong) }),
    };
  });
  return {
    kind: 'place' as const,
    prompt: s.common.ask,
    pins: s.pins.map(pinOut) as Pin[],
    ...(decoys.length && { decoys }),
    ...(misses.length && { misses }),
    hints: s.common.hints,
    ...(s.common.explanation && { explanation: s.common.explanation }),
    ...(s.common.skill && { skill: s.common.skill }),
    ...(s.common.onwrong && {
      onwrong: {
        slide: s.common.onwrong.slide,
        ...(s.common.onwrong.retry && { retry: true }),
      },
    }),
  };
}

const fmt = (n: number) => String(Math.round(n * 100) / 100);

function cardScale(scene: SceneIR) {
  const [x0, x1] = scene.space.xDomain;
  const [y0, y1] = scene.space.yDomain!;
  const sx = (CARD_W - 2 * CARD_PAD) / (x1 - x0);
  const sy = (CARD_H - 2 * CARD_PAD) / (y1 - y0);
  return scene.space.aspect === 'equal' ? [Math.min(sx, sy), Math.min(sx, sy)] : [sx, sy];
}

const centre = (s: Spot): [number, number] => [s.x + (s.w ?? 0) / 2, s.y + (s.h ?? 0) / 2];
const inside = ([x, y]: [number, number], s: Spot) =>
  s.w !== undefined && x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h!;

function spotOf(pin: PinOut, objects: SceneObjectLike[], scene: SceneIR): Spot {
  if ('part' in pin) {
    const box: Box | null = partBox(pin.part, objects, true);
    if (box) return { text: pin.text, ...box };
    const spot = partSpot(pin.part, objects);
    if (spot) return { text: pin.text, ...spot };
    const hit = partBox(pin.part, objects);
    if (hit) return { text: pin.text, ...hit };
    const named = objects.find((o) => o.id === pin.part);
    const parts = partNames(objects);
    const did = suggest(pin.part, parts);
    throw new CompileError(
      named?.type === 'point'
        ? `pin "${pin.text}" -> ${pin.part}: that point moves, so it can't hold a name. Pin a fixed spot (x, y)`
        : named?.type === 'line' || named?.type === 'vector'
          ? `pin "${pin.text}" -> ${pin.part}: that ${named.type} has no fixed ends, so it has no middle to hold a name. Pin a fixed spot (x, y)`
          : named
            ? `pin "${pin.text}" -> ${pin.part}: ${pin.part} is ${/^[aeiou]/.test(named.type) ? 'an' : 'a'} ${named.type}, which has no one spot to hold a name. Write the spot (x, y) where its name belongs`
            : `pin "${pin.text}" -> ${pin.part}: the scene has no part "${pin.part}"${did}.${parts.length ? ` Its parts are ${parts.slice(0, 12).join(', ')}${parts.length > 12 ? ', ...' : ''}.` : ''} Pin a box, span, event, band, ptable cell, rect, point, line or group by its id, or a spot (x, y)`,
      pin.ln
    );
  }
  const [x0, x1] = scene.space.xDomain;
  const [y0, y1] = scene.space.yDomain!;
  if (pin.x < x0 || pin.x > x1 || pin.y < y0 || pin.y > y1)
    throw new CompileError(
      `pin "${pin.text}" at (${fmt(pin.x)}, ${fmt(pin.y)}) is outside the scene: x runs ${fmt(x0)} to ${fmt(x1)}, y runs ${fmt(y0)} to ${fmt(y1)}. Pins are scene coordinates, not pixels`,
      pin.ln
    );
  return { text: pin.text, x: pin.x, y: pin.y };
}

function checkApart(spots: Spot[], lines: number[], scene: SceneIR) {
  const [sx, sy] = cardScale(scene);
  for (let i = 0; i < spots.length; i++)
    for (let j = i + 1; j < spots.length; j++) {
      const [a, b] = [spots[i], spots[j]];
      const [ca, cb] = [centre(a), centre(b)];
      if (inside(ca, b) || inside(cb, a))
        throw new CompileError(
          `pins "${a.text}" and "${b.text}" sit on top of each other: one spot is inside the other. Give each name its own spot`,
          lines[j]
        );
      if (a.w !== undefined || b.w !== undefined) continue;
      const [dx, dy] = [cb[0] - ca[0], cb[1] - ca[1]];
      const px = Math.hypot(dx * sx, dy * sy);
      if (px >= FINGERTIP_PX) continue;
      const apart = Math.hypot(dx, dy);
      throw new CompileError(
        `pins "${a.text}" and "${b.text}" are ${fmt(apart)} apart. A fingertip needs about ${fmt((apart * FINGERTIP_PX) / Math.max(px, 1e-9))} in this scene, so move them apart`,
        lines[j]
      );
    }
}

export function placeOnScene<T extends { kind: 'place'; pins: Pin[] }>(
  exercise: T,
  scene: SceneIR | undefined,
  ln: number
): T {
  if (!scene)
    throw new CompileError(
      "place puts names on the scene it belongs to, and this slide has none. Put the figure, flow or timeline in a scene on the same slide",
      ln
    );
  const pins = exercise.pins.filter((pin): pin is PinOut => 'ln' in pin);
  const objects = scene.objects as unknown as SceneObjectLike[];
  const spots = pins.map((pin) => spotOf(pin, objects, scene));
  checkApart(
    spots,
    pins.map((pin) => pin.ln),
    scene
  );
  return { ...exercise, pins: spots };
}
