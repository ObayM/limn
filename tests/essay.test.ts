import { describe, it, expect } from 'vitest';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import { answerText, emptyMemory, remember, withMemory } from '@/engine/runtime/memory';
import { exercises, ESSAY_GRADES } from '../src/components/lesson/exercises';

const lessonOf = (body: string, head = '') =>
  lessonSchema.parse(
    compileLesson(`lesson "L" {\n${head}\n  slide "s" {\n    id: "s"\n${body}\n  }\n}`)
  );
const essayOf = (body: string, head = '') => {
  const ex = lessonOf(body, head).slides[0].exercise!;
  if (ex.kind !== 'essay') throw new Error(`expected an essay, got ${ex.kind}`);
  return ex;
};
const failing =
  (body: string, head = '') =>
  () =>
    lessonOf(body, head);

const AMMETER = `    essay {
      ask "Why is an ammeter wired in series?"
      > So the whole current passes through it,
      > and its tiny resistance leaves that current as it was.
    }`;

describe('essay exercise compile', () => {
  it('keeps the question and joins the model answer like prose', () => {
    expect(essayOf(AMMETER)).toEqual({
      kind: 'essay',
      prompt: 'Why is an ammeter wired in series?',
      model:
        'So the whole current passes through it,\nand its tiny resistance leaves that current as it was.',
      hints: [],
    });
  });

  it('takes a skill, hints, a note and a detour like any other exercise', () => {
    const lesson = lessonOf(
      `    essay {
      ask "Why?"
      skill: "ammeter-series"
      hint "Think about what it has to measure."
      onwrong: "back" retry
      > Because.
      ! "Examiners look for the word series."
    }
  }
  slide "Back up" {
    id: "back"
    hidden: true
    > One more time.`
    );
    expect(lesson.slides[0].exercise).toMatchObject({
      kind: 'essay',
      skill: 'ammeter-series',
      hints: ['Think about what it has to measure.'],
      explanation: 'Examiners look for the word series.',
      onwrong: { slide: 'back', retry: true },
    });
  });

  it('keeps lists and display math in the model answer as written', () => {
    const ex = essayOf(
      '    essay {\n      ask "Find the rate."\n      > $$\\frac{N}{t} = \\frac{I}{e}$$\n      > - first\n      > - second\n    }'
    );
    expect(ex.model).toBe('$$\\frac{N}{t} = \\frac{I}{e}$$\n- first\n- second');
  });

  it('tints the model answer with the lesson roles', () => {
    const ex = essayOf(
      '    essay {\n      ask "Why?"\n      > The [current]{flow} is the same.\n    }',
      '  role flow = accent'
    );
    expect(ex.model).toBe('The [current]{accent:flow} is the same.');
  });

  it('quotes an earlier answer back inside the model answer', () => {
    const lesson = lessonOf(
      `    numeric {
      ask "How many amps?"
      answer: 2
    }
  }
  slide "Why" {
    id: "why"
    essay {
      ask "Why that many?"
      > You said \${answer("s")} A, and 12 over 6 is 2.
    }`
    );
    const memory = remember(emptyMemory(), lesson.slides[0], '2');
    expect(withMemory(lesson.slides[1], memory).exercise).toMatchObject({
      model: 'You said 2 A, and 12 over 6 is 2.',
    });
  });

  it('refuses a model answer that quotes a slide that is not there', () => {
    expect(
      failing('    essay {\n      ask "Why?"\n      > You said ${answer("nope")}.\n    }')
    ).toThrow(/answer\("nope"\) needs a slide before this one/);
  });

  it('refuses an essay with no question', () => {
    expect(failing('    essay {\n      > Because.\n    }')).toThrow(/essay needs an ask/);
  });

  it('refuses an essay with no model answer', () => {
    expect(failing('    essay {\n      ask "Why?"\n    }')).toThrow(/essay needs its model answer/);
    expect(failing('    essay {\n      ask "Why?"\n      >\n    }')).toThrow(
      /essay needs its model answer/
    );
  });

  it('refuses anything it does not read, and says what it does', () => {
    expect(
      failing('    essay {\n      ask "Why?"\n      answer: 2\n      > Because.\n    }')
    ).toThrow(/unexpected "answer" in essay/);
  });

  it('refuses a glossary word inside it, like every exercise', () => {
    expect(
      failing(
        '    essay {\n      ask "Why?"\n      > The [drift]{term:drift}.\n    }',
        '  term drift "Drift" {\n    > Slow.\n  }'
      )
    ).toThrow(/take \[\.\.\.\]\{term:\.\.\.\} out of the rest of the exercise/);
  });

  it('refuses a second exercise on the slide', () => {
    expect(
      failing(`${AMMETER}\n    numeric {\n      ask "How many?"\n      answer: 2\n    }`)
    ).toThrow(/at most one exercise/);
  });
});

describe('exercises.essay', () => {
  const slide = { exercise: { kind: 'essay', prompt: 'Why?', model: 'Because.' } };

  it('starts with no grade', () => {
    expect(exercises.essay.initial()).toBeNull();
  });

  it('is complete once one of the three grades is picked', () => {
    expect(exercises.essay.isComplete(slide, null)).toBe(false);
    expect(exercises.essay.isComplete(slide, 'shown')).toBe(false);
    for (const grade of ESSAY_GRADES) expect(exercises.essay.isComplete(slide, grade)).toBe(true);
  });

  it('counts only a full "got it" as right', () => {
    expect(exercises.essay.check(slide, 'got')).toBe(true);
    expect(exercises.essay.check(slide, 'partly')).toBe(false);
    expect(exercises.essay.check(slide, 'missed')).toBe(false);
    expect(exercises.essay.check(slide, 'anything')).toBe(false);
  });

  it('is checked by the grade itself, with no Check button', () => {
    expect(exercises.essay.self).toBe(true);
    expect('self' in exercises.quiz).toBe(false);
  });

  it('tells the review card how well it was recalled', () => {
    expect(exercises.essay.recall(slide, 'got')).toBe('good');
    expect(exercises.essay.recall(slide, 'partly')).toBe('hard');
    expect(exercises.essay.recall(slide, 'missed')).toBe('again');
    expect(exercises.essay.recall(slide, undefined)).toBe('again');
  });

  it('leaves no answer for the lesson to quote back', () => {
    const real = lessonOf(AMMETER).slides[0];
    expect(answerText(real, 'got')).toBeUndefined();
  });
});
