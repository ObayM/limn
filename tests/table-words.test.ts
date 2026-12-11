import { describe, it, expect } from 'vitest';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import { exercises } from '../src/components/lesson/exercises';
import { wrongBranch } from '@/engine/runtime/flow';

const lesson = (table: string, extra = '') =>
  `lesson "L" {\n  slide "s" {\n    id: "s"\n    table {\n${table}\n    }\n  }\n${extra}}`;

const slideOf = (table: string, extra = '') =>
  lessonSchema.parse(compileLesson(lesson(table, extra))).slides[0];

const tableOf = (table: string) => {
  const ex = slideOf(table).exercise!;
  if (ex.kind !== 'table') throw new Error('not a table');
  return ex;
};

const failure = (table: string) => {
  try {
    compileLesson(lesson(table));
  } catch (e) {
    return (e as Error).message;
  }
  return 'compiled';
};

const MASTITIS = `      ask "Tell engorgement from mastitis."
      header: ["", "Engorgement", "Mastitis"]
      bank: ["Day 3-4", "Usually week 2-3", "Both breasts", "One breast, one area"]
      row: "When", blank("Day 3-4"), blank("Usually week 2-3")
      row: "Where", blank("Both breasts"), blank("One breast, one area")`;

describe('a table of words', () => {
  it('lifts the leading words into row labels and the corner off the header', () => {
    const ex = tableOf(MASTITIS);
    expect(ex.rowLabels).toEqual(['When', 'Where']);
    expect(ex.header).toEqual(['Engorgement', 'Mastitis']);
    expect(ex.corner).toBeUndefined();
    expect(ex.rows[0]).toEqual([
      { blank: true, answerText: 'Day 3-4' },
      { blank: true, answerText: 'Usually week 2-3' },
    ]);
    expect(ex.bank).toHaveLength(4);
  });

  it('keeps a named corner, and a header with only the data columns', () => {
    const named = tableOf(MASTITIS.replace('["", "Engorgement"', '["Sign", "Engorgement"'));
    expect(named.corner).toBe('Sign');
    const short = tableOf(MASTITIS.replace('["", "Engorgement"', '["Engorgement"'));
    expect(short.header).toEqual(['Engorgement', 'Mastitis']);
  });

  it('keeps rows: as the labels, with word cells as given cells', () => {
    const ex = tableOf(`      ask "Conjugate hablar."
      rows: ["yo", "tú"]
      header: ["present", "past"]
      bank: ["hablo", "hablé", "hablas"]
      row: blank("hablo"), blank("hablé")
      row: blank("hablas"), "hablaste"`);
    expect(ex.rowLabels).toEqual(['yo', 'tú']);
    expect(ex.rows[1][1]).toEqual({ text: 'hablaste' });
  });

  it('does not lift labels when only some rows start with words', () => {
    const ex = tableOf(`      ask "fill it"
      bank: ["a", "b"]
      row: "x", blank("a")
      row: 1, blank("b")`);
    expect(ex.rowLabels).toBeUndefined();
    expect(ex.rows[0][0]).toEqual({ text: 'x' });
  });

  it('mixes typed number blanks with word blanks', () => {
    const ex = tableOf(`      ask "fill it"
      header: ["", "rate", "rhythm"]
      bank: ["regular", "irregular"]
      row: "Sinus", blank(72), blank("regular")
      row: "AF", 110, blank("irregular")`);
    const slide = slideOf(`      ask "fill it"
      header: ["", "rate", "rhythm"]
      bank: ["regular", "irregular"]
      row: "Sinus", blank(72), blank("regular")
      row: "AF", 110, blank("irregular")`);
    expect(ex.rows[0][0]).toEqual({ blank: true, answer: 72 });
    const reg = exercises.table;
    expect(reg.isComplete(slide, ['72', 'regular', ''])).toBe(false);
    expect(reg.isComplete(slide, ['', 'regular', 'irregular'])).toBe(false);
    expect(reg.check(slide, ['72', 'regular', 'irregular'])).toBe(true);
    expect(reg.check(slide, ['72', 'irregular', 'regular'])).toBe(false);
    expect(reg.check(slide, reg.solution(slide))).toBe(true);
  });

  it('carries a wrong line on a word blank to its why and its detour', () => {
    const slide = slideOf(
      `      ask "fill it"
      bank: ["Day 3-4", "Week 2"]
      row: "When", blank("Day 3-4") { wrong "Week 2" "That is mastitis." -> "late" }, blank("Week 2")`,
      '  slide "late" {\n    hidden: true\n    > Mastitis comes later.\n  }\n'
    );
    const ex = slide.exercise!;
    if (ex.kind !== 'table') throw new Error('not a table');
    expect(ex.rows[0][0]).toEqual({
      blank: true,
      answerText: 'Day 3-4',
      wrong: [{ text: 'Week 2', why: 'That is mastitis.', onwrong: { slide: 'late' } }],
    });
    expect(exercises.table.trace(slide, ['Week 2', 'Day 3-4'])).toEqual({ wrong: '0:0' });
    expect(wrongBranch(slide, ['Week 2', 'Day 3-4'])?.slideId).toBe('late');
  });

  it('shows a miss when its word sits in a cell that is not its own', () => {
    const slide = slideOf(`      ask "fill it"
      header: ["", "DKA", "HHS"]
      bank: ["High", "Absent", "Low"]
      row: "Ketones", blank("High"), blank("Absent")
      miss "High" "HHS makes few ketones."
      miss "Low" "Ketones are never just low here."`);
    const ex = slide.exercise!;
    if (ex.kind !== 'table') throw new Error('not a table');
    expect(ex.misses).toEqual([
      { text: 'High', why: 'HHS makes few ketones.' },
      { text: 'Low', why: 'Ketones are never just low here.' },
    ]);
    expect(exercises.table.trace(slide, ['High', 'Absent'])).toEqual({});
    expect(exercises.table.trace(slide, ['Absent', 'High'])).toEqual({ miss: '0' });
    expect(exercises.table.trace(slide, ['Low', 'High'])).toEqual({ miss: '0,1' });
  });

  it('leaves numeric tables as they were', () => {
    const ex = tableOf(`      ask "fill it"
      header: ["x", "y"]
      row: 1, blank(2)`);
    expect(ex).not.toHaveProperty('bank');
    expect(ex.rows).toEqual([[{ value: 1 }, { blank: true, answer: 2 }]]);
  });
});

describe('table of words errors', () => {
  it('asks for a bank when a blank holds words', () => {
    expect(
      failure(`      ask "fill it"
      row: "When", blank("Day 3-4")`)
    ).toMatch(/blank\("Day 3-4"\) is words, so the table needs a bank:/);
  });

  it('names the nearest bank word for a typo', () => {
    expect(
      failure(`      ask "fill it"
      bank: ["Both breasts", "One breast"]
      row: "Where", blank("Both breast"), blank("One breast")`)
    ).toMatch(/blank\("Both breast"\) isn't in the bank — did you mean "Both breasts"\?/);
  });

  it('gives a word that answers two blanks two chips', () => {
    const ex = tableOf(`      ask "fill it"
      bank: ["Yes", "No", "Maybe"]
      row: "A", blank("Yes"), blank("No")
      row: "B", blank("Yes"), blank("Yes")`);
    expect(ex.bank).toEqual(['Yes', 'Yes', 'Yes', 'No', 'Maybe']);
  });

  it('adds an answer the bank left out, unless the bank holds a near spelling of it', () => {
    const ex = tableOf(`      ask "fill it"
      bank: ["Hemorrhage", "Distended"]
      row: "Veins", blank("Flat"), blank("Distended")
      row: "Cause", blank("Hemorrhage"), "Pump failure"`);
    expect(ex.bank).toEqual(['Hemorrhage', 'Distended', 'Flat']);
  });

  it('tells a short row how many cells it needs', () => {
    expect(
      failure(`      ask "fill it"
      bank: ["Low"]
      row: "pH", blank("Low"), "High"
      row: "Bicarbonate", blank("Low")`)
    ).toMatch(/^line 8: this row has 2 cells and the first row has 3; every row needs one cell per column, so write "" for an empty one/);
  });

  it('says where a wrong line goes when it names its own blank', () => {
    expect(
      failure(`      ask "fill it"
      bank: ["Type 1", "Type 2"]
      row: "Type", blank("Type 1"), blank("Type 2") { wrong "Type 2" "DKA is type 1." }`)
    ).toMatch(
      /wrong "Type 2" is this blank's own answer\. To explain "Type 2" put in the wrong cell, write miss "Type 2" "why"/
    );
  });

  it('wants a given word cell bare', () => {
    expect(
      failure(`      ask "fill it"
      bank: ["High"]
      row: "Melting", blank("High"), given("Often low")`)
    ).toMatch(/a given cell is just its words in quotes, "Often low", with no given\(\.\.\.\)/);
  });

  it('checks a miss against the bank', () => {
    expect(
      failure(`      ask "fill it"
      bank: ["High", "Absent"]
      row: "K", blank("High"), blank("Absent")
      miss "Hihg" "no"`)
    ).toMatch(/miss "Hihg" isn't in the bank — did you mean "High"\?/);
    expect(
      failure(`      ask "fill it"
      row: 1, blank(2)
      miss "2" "no"`)
    ).toMatch(/miss "2" explains a bank word put in the wrong cell, and this table has no bank:/);
  });

  it('refuses a bank with no word blank', () => {
    expect(
      failure(`      ask "fill it"
      bank: ["1", "2"]
      row: 1, blank(2)`)
    ).toMatch(/bank: is for word blanks/);
  });

  it('wants quotes round a bare word', () => {
    expect(
      failure(`      ask "fill it"
      bank: ["a"]
      row: When, blank("a")`)
    ).toMatch(/a word in a table goes in quotes: "When"/);
    expect(
      failure(`      ask "fill it"
      bank: ["hablo"]
      row: "yo", blank(hablo)`)
    ).toMatch(/a word blank puts its answer in quotes: blank\("hablo"\)/);
  });

  it("checks a word blank's wrong lines against the bank", () => {
    expect(
      failure(`      ask "fill it"
      bank: ["a", "b"]
      row: "x", blank("a") { wrong 3 "no" }`)
    ).toMatch(/its wrong lines name a bank word/);
    expect(
      failure(`      ask "fill it"
      bank: ["a", "b"]
      row: "x", blank("a") { wrong "c" "no" }`)
    ).toMatch(/wrong "c" isn't in the bank/);
    expect(
      failure(`      ask "fill it"
      bank: ["a", "b"]
      row: "x", blank("a") { wrong "a" "no" }`)
    ).toMatch(/is this blank's own answer/);
  });

  it('counts header names against the columns after the labels', () => {
    expect(
      failure(`      ask "fill it"
      header: ["a", "b", "c", "d"]
      bank: ["x"]
      row: "r", blank("x"), "y"`)
    ).toMatch(
      /header has 4 names for 2 columns after the row labels; give 2, or 3 with the corner first/
    );
  });

  it('keeps words out of a vector', () => {
    expect(
      failure(`      ask "fill it"
      vector: "a", blank(2)`)
    ).toMatch(/a vector takes numbers/);
  });
});
