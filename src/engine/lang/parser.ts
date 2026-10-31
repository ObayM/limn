import type { Token, TT } from './tokens';
import type { Expr, PropMap, Stmt } from './ast';
import { CompileError } from './errors';
import type { ParserCtx } from './parse/ctx';
import { parseArrow } from './parse/expr';
import { parseParam } from './constructs/state/param';
import { parseBoolDecl } from './constructs/state/bool';
import { parseChoice } from './constructs/state/choice';
import { parseLet } from './constructs/logic/let';
import { parseDef } from './constructs/logic/def';
import { parseFor } from './constructs/logic/for';
import { parseRepeat } from './constructs/logic/repeat';
import { parseIf } from './constructs/logic/if';
import { parseReveal } from './constructs/logic/reveal';
import { parseCurve } from './constructs/objects/curve';
import { parseArea } from './constructs/objects/area';
import { parsePoint } from './constructs/objects/point';
import { parseLine } from './constructs/objects/line';
import { parseLabel } from './constructs/objects/label';
import { parseRect } from './constructs/objects/rect';
import { parseCircle } from './constructs/objects/circle';
import { parsePolygon } from './constructs/objects/polygon';
import { parseVector } from './constructs/objects/vector';
import { parseArc } from './constructs/objects/arc';
import { parseSpan } from './constructs/annotations/span';
import { parsePointer } from './constructs/annotations/callout';
import { parseAngle } from './constructs/annotations/angle';
import { parseImage } from './constructs/objects/image';
import { parseGas } from './constructs/video/gas';
import { parseCut } from './constructs/video/cut';
import { parsePoint3 } from './constructs/objects3/point3';
import { parseSegment3 } from './constructs/objects3/segment3';
import { parsePolygon3 } from './constructs/objects3/polygon3';
import { parsePlane3 } from './constructs/objects3/plane3';
import { parseLabel3 } from './constructs/objects3/label3';
import { parseArc3 } from './constructs/objects3/arc3';
import { parsePart } from './constructs/circuit/part';
import { parseSlider } from './constructs/controls/slider';
import { parseToggle } from './constructs/controls/toggle';
import { parseStepper } from './constructs/controls/stepper';
import { parsePicker } from './constructs/controls/picker';
import { parseButton } from './constructs/controls/button';
import { parseStep } from './constructs/timeline/step';
import { parseMorph } from './constructs/logic/morph';
import { parseCallStmt } from './constructs/logic/call';
import { parseLesson } from './constructs/lesson/lesson';
import { parseVideo } from './constructs/video/video';
import { parseScene } from './constructs/body/scene';

// the whole parser lives in one closure over (tokens, pos); makeParser exposes
// the two entry points — a full file, or a bare expression (f-string fragments etc.)
function makeParser(tokens: Token[]) {
  const p = { tokens, pos: 0 } as ParserCtx;

  const peek = () => tokens[p.pos];
  const at = (raw: string) => tokens[p.pos].type === 'IDENT' && tokens[p.pos].raw === raw;
  const check = (type: TT) => tokens[p.pos].type === type;

  function eat(type: TT, raw?: string): Token {
    const t = tokens[p.pos];
    if (t.type !== type || (raw != null && t.raw !== raw)) {
      const got = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
      const want = raw ? `"${raw}"` : type;
      throw new CompileError(`expected ${want}, got ${got}`, t.line, t.col);
    }
    p.pos++;
    return t;
  }

  const eatIdent = () => eat('IDENT').raw;
  const skipNL = () => {
    while (check('NL')) p.pos++;
  };

  function endStmt() {
    if (!check('NL') && !check('RC') && !check('EOF')) {
      const t = peek();
      throw new CompileError(`expected end of statement, got ${t.type} "${t.raw}"`, t.line, t.col);
    }
    skipNL();
  }

  function parseExpr(): Expr {
    return parseArrow(p);
  }

  // trailing `{ key: value, ... }` modifier block. optional — omit entirely if
  // there's nothing to configure. lines can be newline- or comma-separated (or both).
  function parsePropsBlock(): PropMap {
    const props: PropMap = new Map();
    if (!check('LC')) return props;
    p.pos++;
    skipNL();
    while (!check('RC') && !check('EOF')) {
      const key = eatIdent();
      if (check('COLON')) {
        p.pos++;
        props.set(key, parseExpr());
      } else {
        props.set(key, true);
      }
      if (check('COMMA')) p.pos++;
      skipNL();
    }
    eat('RC');
    return props;
  }

  function parseBraceBlock(): Stmt[] {
    eat('LC');
    skipNL();
    const stmts: Stmt[] = [];
    while (!check('RC') && !check('EOF')) {
      const s = parseStmt();
      if (s) stmts.push(s);
      skipNL();
    }
    eat('RC');
    return stmts;
  }

  function parseStmt(): Stmt | null {
    skipNL();
    const tok = tokens[p.pos];
    if (tok.type === 'EOF' || tok.type === 'RC') return null;

    const ln = tok.line;

    if (tok.type !== 'IDENT') {
      throw new CompileError(`expected statement, got ${tok.type}`, tok.line, tok.col);
    }

    switch (tok.raw) {
      case 'param':
        return parseParam(p, ln);
      case 'bool':
        return parseBoolDecl(p, ln);
      case 'choice':
        return parseChoice(p, ln);
      case 'let':
        return parseLet(p, ln);
      case 'def':
        return parseDef(p, ln);
      case 'for':
        return parseFor(p, ln);
      case 'repeat':
        return parseRepeat(p, ln);
      case 'if':
        return parseIf(p, ln);
      case 'reveal':
        return parseReveal(p, ln);
      case 'curve':
        return parseCurve(p, ln);
      case 'area':
        return parseArea(p, ln);
      case 'point':
        return parsePoint(p, ln);
      case 'line':
        return parseLine(p, ln);
      case 'label':
        return parseLabel(p, ln);
      case 'rect':
        return parseRect(p, ln);
      case 'circle':
        return parseCircle(p, ln);
      case 'polygon':
        return parsePolygon(p, ln);
      case 'vector':
        return parseVector(p, ln);
      case 'arc':
        return parseArc(p, ln);
      case 'brace':
      case 'dimension':
      case 'slope':
      case 'highlight':
        return parseSpan(p, ln);
      case 'callout':
        return parsePointer(p, ln);
      case 'angle':
        return parseAngle(p, ln);
      case 'image':
        return parseImage(p, ln);
      case 'gas':
        return parseGas(p, ln);
      case 'cut':
        return parseCut(p, ln);
      case 'point3':
        return parsePoint3(p, ln);
      case 'segment3':
        return parseSegment3(p, ln);
      case 'polygon3':
        return parsePolygon3(p, ln);
      case 'plane3':
        return parsePlane3(p, ln);
      case 'label3':
        return parseLabel3(p, ln);
      case 'arc3':
        return parseArc3(p, ln);
      case 'battery':
      case 'resistor':
      case 'lamp':
      case 'rheostat':
      case 'switch':
      case 'wire':
      case 'ammeter':
      case 'voltmeter':
      case 'node':
        return parsePart(p, ln);
      case 'slider':
        return parseSlider(p, ln);
      case 'toggle':
        return parseToggle(p, ln);
      case 'stepper':
        return parseStepper(p, ln);
      case 'picker':
        return parsePicker(p, ln);
      case 'button':
        return parseButton(p, ln);
      case 'step':
        return parseStep(p, ln);
      case 'morph':
        return parseMorph(p, ln);
      default:
        return parseCallStmt(p, ln);
    }
  }

  // --- lesson-level grammar -------------------------------------------------

  function parseNumber(): number {
    let sign = 1;
    if (check('MINUS')) {
      p.pos++;
      sign = -1;
    } else if (check('PLUS')) {
      p.pos++;
    }
    const t = eat('NUM');
    return sign * Number(t.raw);
  }

  function parseLiteralValue(): number | boolean | string {
    if (check('STR')) {
      return eatStr();
    }
    if (at('true')) {
      p.pos++;
      return true;
    }
    if (at('false')) {
      p.pos++;
      return false;
    }
    if (check('NUM') || check('MINUS') || check('PLUS')) {
      return parseNumber();
    }
    const t = peek();
    throw new CompileError(
      `expected number, boolean, or string, got ${t.type} "${t.raw}"`,
      t.line,
      t.col
    );
  }

  function unexpectedIn(where: string, holds: string): never {
    const t = peek();
    const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
    throw new CompileError(`unexpected ${what} in ${where}; it holds ${holds}`, t.line, t.col);
  }

  // a bracketed list of strings: ["(", ")", "x", "+"]
  function parseStrList(): string[] {
    eat('LB');
    const out: string[] = [];
    while (!check('RB') && !check('EOF')) {
      out.push(eatStr());
      if (!check('RB')) eat('COMMA');
    }
    eat('RB');
    return out;
  }

  function parseId(): Expr {
    const t = tokens[p.pos];
    if (t.type === 'IDENT') {
      p.pos++;
      return { k: 'id', name: t.raw };
    }
    if (t.type === 'FSTR') {
      p.pos++;
      return { k: 'str', v: t.raw, fstr: true };
    }
    if (t.type === 'STR') {
      p.pos++;
      return { k: 'str', v: t.raw, fstr: false };
    }
    throw new CompileError(`expected object id, got ${t.type}`, t.line, t.col);
  }

  function eatStr(): string {
    const tok = tokens[p.pos];
    if (tok.type !== 'STR' && tok.type !== 'FSTR') {
      throw new CompileError(`expected string, got ${tok.type}`, tok.line, tok.col);
    }
    p.pos++;
    return tok.raw;
  }

  function parseFile(): Stmt[] {
    skipNL();
    if (at('lesson')) {
      const lesson = parseLesson(p, peek().line);
      skipNL();
      if (!check('EOF')) {
        const t = peek();
        throw new CompileError('unexpected content after the lesson block', t.line, t.col);
      }
      return [lesson];
    }
    if (at('video')) {
      const video = parseVideo(p, peek().line);
      skipNL();
      if (!check('EOF')) {
        const t = peek();
        throw new CompileError('unexpected content after the video block', t.line, t.col);
      }
      return [video];
    }
    if (!at('scene')) {
      const t = peek();
      throw new CompileError(
        'a Prism file must start with a "scene <type> { ... }", "lesson", or "video" block',
        t.line,
        t.col
      );
    }
    const scene = parseScene(p, peek().line);
    skipNL();
    if (!check('EOF')) {
      const t = peek();
      throw new CompileError('unexpected content after the scene block', t.line, t.col);
    }
    return [scene];
  }

  function parseBareExpr(): Expr {
    skipNL();
    const e = parseExpr();
    skipNL();
    if (!check('EOF')) {
      const t = peek();
      throw new CompileError(`unexpected "${t.raw}" after expression`, t.line, t.col);
    }
    return e;
  }

  Object.assign(p, {
    peek,
    at,
    check,
    eat,
    eatIdent,
    skipNL,
    endStmt,
    parseExpr,
    parsePropsBlock,
    parseBraceBlock,
    parseStmt,
    parseNumber,
    parseLiteralValue,
    unexpectedIn,
    parseStrList,
    parseId,
    eatStr,
    parseFile,
    parseBareExpr,
  });

  return { parseFile, parseBareExpr };
}

export function parse(tokens: Token[]): Stmt[] {
  return makeParser(tokens).parseFile();
}

// parse a standalone expression string into an Expr tree — used by the emitter
// for f-string fragments, and later by the legacy-content converter
export function parseExprTokens(tokens: Token[]): Expr {
  return makeParser(tokens).parseBareExpr();
}
