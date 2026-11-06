import { describe, it, expect } from 'vitest';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import { verifyLesson, isBlocking } from '@/engine/verify';

const UNBALANCED_TEX = String.raw`\mathrm{2Fe + 3Cl_2 \rightarrow FeCl_3}`;
const UNBALANCED = `$${UNBALANCED_TEX}$`;
const BALANCED = String.raw`$\mathrm{2Fe + 3Cl_2 \rightarrow 2FeCl_3}$`;
const UNREADABLE = String.raw`$\mathrm{2X + 3Cl_2 \rightarrow FeCl_3}$`;
const OPTED_OUT = String.raw`$\mathrm{2Fe + 3Cl_2 \rightarrow FeCl_3 \relax}$`;

const lesson = (slides: string) => lessonSchema.parse(compileLesson(`lesson "L" {\n${slides}\n}`));

const found = (slides: string) =>
  verifyLesson(lesson(slides)).filter((f) => f.code === 'V_UNBALANCED');

const proseSlide = (eq: string) => `  slide "s" {
    id: "s"
    > Iron burns in chlorine. ${eq}
    quiz {
      ask "pick"
      * "a"
      - "b"
    }
  }`;

const quizSlide = (right: string, wrong: string, why: string) => `  slide "q" {
    id: "q"
    quiz {
      ask "Which is balanced?"
      * "${right}"
      - "${wrong}" { why: "${why}" }
    }
  }`;

describe('V_UNBALANCED', () => {
  it('flags an unbalanced equation in prose, as a warning with the slide and what is off', () => {
    const [f, ...rest] = found(proseSlide(UNBALANCED));
    expect(rest).toEqual([]);
    expect(f.slideId).toBe('s');
    expect(isBlocking(f)).toBe(false);
    expect(f.message).toContain('Fe: 2 left, 1 right');
    expect(f.message).toContain('Cl: 6 left, 3 right');
    expect(f.message).toContain('2Fe + 3Cl_2');
  });

  it('leaves a balanced equation alone', () => {
    expect(found(proseSlide(BALANCED))).toEqual([]);
  });

  it('leaves an equation it cannot read alone', () => {
    expect(found(proseSlide(UNREADABLE))).toEqual([]);
  });

  it('leaves an equation marked with \\relax alone', () => {
    expect(found(proseSlide(OPTED_OUT))).toEqual([]);
  });

  it('leaves a change of state or a physics scaling alone', () => {
    expect(found(proseSlide(String.raw`$\mathrm{Mn^{2+}} \to \mathrm{Mn^{3+}}$`))).toEqual([]);
    expect(found(proseSlide(String.raw`$V \to 2V$`))).toEqual([]);
  });

  it('reports the same equation once per slide', () => {
    expect(found(proseSlide(`${UNBALANCED} and again ${UNBALANCED}`))).toHaveLength(1);
  });

  it('skips an unbalanced equation in a wrong option and its why, flags it in the right one', () => {
    expect(found(quizSlide(BALANCED, UNBALANCED, `not ${UNBALANCED}`))).toEqual([]);
    expect(found(quizSlide(UNBALANCED, BALANCED, 'x'))).toHaveLength(1);
  });

  it('skips a wrong note on a numeric answer', () => {
    const body = `  slide "n" {
    id: "n"
    numeric {
      ask "How many Cl atoms on the left?"
      answer: 6
      wrong 3 "You wrote ${UNBALANCED}, which is short"
    }
  }`;
    expect(found(body)).toEqual([]);
  });

  it('reads a law, a callout and a hint', () => {
    const body = `  slide "a" {
    id: "a"
    law "Burning" {
      tex: "${UNBALANCED_TEX}"
    }
  }
  slide "b" {
    id: "b"
    definition "Careful" {
      > ${UNBALANCED}
    }
  }
  slide "c" {
    id: "c"
    numeric {
      ask "Cl atoms?"
      answer: 6
      hint "Look at ${UNBALANCED}"
    }
  }`;
    expect(found(body).map((f) => f.slideId)).toEqual(['a', 'b', 'c']);
  });
});
