import type { Token, TT } from './tokens';
import type {
  Expr,
  PropMap,
  Stmt,
  IfCase,
  SlideStmt,
  ShotStmt,
  ScreenStmt,
  VideoItemNode,
  QuizOption,
  Branch,
  WrongAnswer,
  MatchMiss,
  TableCell,
  ExerciseCommon,
  HotspotTarget,
  WorkedStep,
  WorkedStmt,
  PartKind,
  CalloutTone,
  SpanKind,
} from './ast';
import { CompileError } from './errors';

const SPACE_PROPS = new Set([
  'x',
  'y',
  'z',
  'camera',
  'grid',
  'axes',
  'aspect',
  'alt',
  'probe',
  'height',
  'carriers',
]);

const VIDEO_PROPS = new Set(['title', 'lang', 'subject', 'lesson']);
const SHOT_PROPS = new Set(['id']);

function splitParts(text: string, ln: number): string[] {
  if (text.trim() === '') {
    throw new CompileError('line cannot be empty', ln);
  }
  const parts: string[] = [];
  let current = '';
  let inMath = false;
  let inDoubleMath = false;
  let i = 0;
  while (i < text.length) {
    if (text[i] === '\\' && i + 1 < text.length) {
      current += text[i] + text[i + 1];
      i += 2;
      continue;
    }
    if (!inMath && text.startsWith('$$', i)) {
      inDoubleMath = !inDoubleMath;
      current += '$$';
      i += 2;
      continue;
    }
    if (!inDoubleMath && text[i] === '$') {
      inMath = !inMath;
      current += '$';
      i++;
      continue;
    }
    if (!inMath && !inDoubleMath && text.slice(i, i + 3) === ' | ') {
      const trimmed = current.trim();
      if (trimmed === '') {
        throw new CompileError('line cannot have an empty part', ln);
      }
      parts.push(trimmed);
      current = '';
      i += 3;
      continue;
    }
    current += text[i];
    i++;
  }
  const lastTrimmed = current.trim();
  if (lastTrimmed === '') {
    throw new CompileError('line cannot have an empty part', ln);
  }
  parts.push(lastTrimmed);
  return parts;
}

// the whole parser lives in one closure over (tokens, pos); makeParser exposes
// the two entry points — a full file, or a bare expression (f-string fragments etc.)
function makeParser(tokens: Token[]) {
  let pos = 0;

  const peek = () => tokens[pos];
  const at = (raw: string) => tokens[pos].type === 'IDENT' && tokens[pos].raw === raw;
  const check = (type: TT) => tokens[pos].type === type;

  function eat(type: TT, raw?: string): Token {
    const t = tokens[pos];
    if (t.type !== type || (raw != null && t.raw !== raw)) {
      const got = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
      const want = raw ? `"${raw}"` : type;
      throw new CompileError(`expected ${want}, got ${got}`, t.line, t.col);
    }
    pos++;
    return t;
  }

  const eatIdent = () => eat('IDENT').raw;
  const skipNL = () => {
    while (check('NL')) pos++;
  };

  function endStmt() {
    if (!check('NL') && !check('RC') && !check('EOF')) {
      const t = peek();
      throw new CompileError(`expected end of statement, got ${t.type} "${t.raw}"`, t.line, t.col);
    }
    skipNL();
  }

  function parseExpr(): Expr {
    return parseArrow();
  }

  function parseArrow(): Expr {
    const l = parseOr();
    if (check('ARROW')) {
      pos++;
      return { k: 'arrow', from: l, to: parseOr() };
    }
    return l;
  }

  function parseOr(): Expr {
    let l = parseAnd();
    while (at('or')) {
      pos++;
      l = { k: 'bin', op: 'or', l, r: parseAnd() };
    }
    return l;
  }

  function parseAnd(): Expr {
    let l = parseNot();
    while (at('and')) {
      pos++;
      l = { k: 'bin', op: 'and', l, r: parseNot() };
    }
    return l;
  }

  function parseNot(): Expr {
    if (at('not')) {
      pos++;
      return { k: 'un', op: 'not', e: parseNot() };
    }
    return parseCmp();
  }

  function parseCmp(): Expr {
    const l = parseAdd();
    const ops: Record<TT, string> = {
      EQ: '==',
      NEQ: '!=',
      LT: '<',
      LTE: '<=',
      GT: '>',
      GTE: '>=',
    } as any;
    const op = ops[peek().type as TT];
    if (op) {
      pos++;
      return { k: 'bin', op, l, r: parseAdd() };
    }
    return l;
  }

  function parseAdd(): Expr {
    let l = parseMul();
    while (check('PLUS') || check('MINUS')) {
      const op = tokens[pos++].raw;
      l = { k: 'bin', op, l, r: parseMul() };
    }
    return l;
  }

  function parseMul(): Expr {
    let l = parseUnary();
    while (check('STAR') || check('SLASH') || check('PCT')) {
      const op = tokens[pos++].raw;
      l = { k: 'bin', op, l, r: parseUnary() };
    }
    return l;
  }

  function parseUnary(): Expr {
    if (check('MINUS') || check('PLUS')) {
      const op = tokens[pos++].raw;
      return { k: 'un', op, e: parsePow() };
    }
    return parsePow();
  }

  function parsePow(): Expr {
    const l = parsePostfix();
    if (check('CARET')) {
      pos++;
      return { k: 'bin', op: '^', l, r: parseUnary() };
    }
    return l;
  }

  function parsePostfix(): Expr {
    let l = parsePrimary();
    while (check('LP')) {
      if (l.k !== 'id') break;
      pos++;
      const args: Expr[] = [];
      while (!check('RP') && !check('EOF')) {
        args.push(parseExpr());
        if (!check('RP')) eat('COMMA');
      }
      eat('RP');
      l = { k: 'call', fn: l.name, args };
    }
    if (check('DOT')) {
      const t = peek();
      throw new CompileError(
        'member access ("a.b") is not supported — positions are expressions of state',
        t.line,
        t.col
      );
    }
    return l;
  }

  function parsePrimary(): Expr {
    const t = tokens[pos];

    if (t.type === 'NUM') {
      pos++;
      return { k: 'num', v: parseFloat(t.raw) };
    }

    if (t.type === 'STR') {
      pos++;
      return { k: 'str', v: t.raw, fstr: false };
    }

    if (t.type === 'FSTR') {
      pos++;
      return { k: 'str', v: t.raw, fstr: true };
    }

    if (t.type === 'IDENT') {
      if (t.raw === 'true') {
        pos++;
        return { k: 'bool', v: true };
      }
      if (t.raw === 'false') {
        pos++;
        return { k: 'bool', v: false };
      }
      if (t.raw === 'None') {
        // used to silently become Infinity, which made baffling off-screen geometry
        throw new CompileError('"None" is not supported — omit the prop instead', t.line, t.col);
      }
      pos++;
      return { k: 'id', name: t.raw };
    }

    if (t.type === 'LP') {
      pos++;
      if (check('RP')) {
        pos++;
        return { k: 'tuple', items: [] };
      }
      const first = parseExpr();
      if (check('COMMA')) {
        pos++;
        const items = [first];
        while (!check('RP') && !check('EOF')) {
          items.push(parseExpr());
          if (!check('RP')) eat('COMMA');
        }
        eat('RP');
        return { k: 'tuple', items };
      }
      eat('RP');
      return first;
    }

    if (t.type === 'LB') {
      pos++;
      const items: Expr[] = [];
      while (!check('RB') && !check('EOF')) {
        items.push(parseExpr());
        if (!check('RB')) eat('COMMA');
      }
      eat('RB');
      return { k: 'list', items };
    }

    if (t.type === 'LC') {
      pos++;
      skipNL();
      const entries: [string, Expr][] = [];
      while (!check('RC') && !check('EOF')) {
        const key = eatIdent();
        eat('COLON');
        entries.push([key, parseExpr()]);
        if (check('COMMA')) pos++;
        skipNL();
      }
      eat('RC');
      return { k: 'dict', entries };
    }

    throw new CompileError(`unexpected token "${t.raw}" (${t.type})`, t.line, t.col);
  }

  // trailing `{ key: value, ... }` modifier block. optional — omit entirely if
  // there's nothing to configure. lines can be newline- or comma-separated (or both).
  function parsePropsBlock(): PropMap {
    const props: PropMap = new Map();
    if (!check('LC')) return props;
    pos++;
    skipNL();
    while (!check('RC') && !check('EOF')) {
      const key = eatIdent();
      if (check('COLON')) {
        pos++;
        props.set(key, parseExpr());
      } else {
        props.set(key, true);
      }
      if (check('COMMA')) pos++;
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
    const tok = tokens[pos];
    if (tok.type === 'EOF' || tok.type === 'RC') return null;

    const ln = tok.line;

    if (tok.type !== 'IDENT') {
      throw new CompileError(`expected statement, got ${tok.type}`, tok.line, tok.col);
    }

    switch (tok.raw) {
      case 'param':
        return parseParam(ln);
      case 'bool':
        return parseBoolDecl(ln);
      case 'choice':
        return parseChoice(ln);
      case 'let':
        return parseLet(ln);
      case 'def':
        return parseDef(ln);
      case 'for':
        return parseFor(ln);
      case 'repeat':
        return parseRepeat(ln);
      case 'if':
        return parseIf(ln);
      case 'reveal':
        return parseReveal(ln);
      case 'curve':
        return parseCurve(ln);
      case 'area':
        return parseArea(ln);
      case 'point':
        return parsePoint(ln);
      case 'line':
        return parseLine(ln);
      case 'label':
        return parseLabel(ln);
      case 'rect':
        return parseRect(ln);
      case 'circle':
        return parseCircle(ln);
      case 'polygon':
        return parsePolygon(ln);
      case 'vector':
        return parseVector(ln);
      case 'arc':
        return parseArc(ln);
      case 'brace':
      case 'dimension':
      case 'slope':
      case 'highlight':
        return parseSpan(ln);
      case 'callout':
        return parsePointer(ln);
      case 'angle':
        return parseAngle(ln);
      case 'image':
        return parseImage(ln);
      case 'gas':
        return parseGas(ln);
      case 'cut':
        return parseCut(ln);
      case 'point3':
        return parsePoint3(ln);
      case 'segment3':
        return parseSegment3(ln);
      case 'polygon3':
        return parsePolygon3(ln);
      case 'plane3':
        return parsePlane3(ln);
      case 'label3':
        return parseLabel3(ln);
      case 'arc3':
        return parseArc3(ln);
      case 'battery':
      case 'resistor':
      case 'lamp':
      case 'rheostat':
      case 'switch':
      case 'wire':
      case 'ammeter':
      case 'voltmeter':
      case 'node':
        return parsePart(ln);
      case 'slider':
        return parseSlider(ln);
      case 'toggle':
        return parseToggle(ln);
      case 'stepper':
        return parseStepper(ln);
      case 'picker':
        return parsePicker(ln);
      case 'button':
        return parseButton(ln);
      case 'step':
        return parseStep(ln);
      case 'morph':
        return parseMorph(ln);
      default:
        return parseCallStmt(ln);
    }
  }

  function parseScene(ln: number): Stmt {
    eat('IDENT', 'scene');
    const spaceType = eatIdent();
    eat('LC');
    skipNL();
    const props: PropMap = new Map();
    const children: Stmt[] = [];
    while (!check('RC') && !check('EOF')) {
      if (check('IDENT') && SPACE_PROPS.has(peek().raw)) {
        const key = eatIdent();
        if (check('COLON')) {
          pos++;
          props.set(key, parseExpr());
          if ((key === 'x' || key === 'y') && check('LC')) props.set(`${key}.axis`, parseExpr());
        } else {
          props.set(key, true);
        }
        endStmt();
      } else {
        const s = parseStmt();
        if (s) children.push(s);
        skipNL();
      }
    }
    eat('RC');
    return { k: 'scene', spaceType, props, children, ln };
  }

  // --- lesson-level grammar -------------------------------------------------

  function parseNumber(): number {
    let sign = 1;
    if (check('MINUS')) {
      pos++;
      sign = -1;
    } else if (check('PLUS')) {
      pos++;
    }
    const t = eat('NUM');
    return sign * Number(t.raw);
  }

  function parseLiteralValue(): number | boolean | string {
    if (check('STR')) {
      return eatStr();
    }
    if (at('true')) {
      pos++;
      return true;
    }
    if (at('false')) {
      pos++;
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

  function parsePause(ln: number): VideoItemNode {
    eat('IDENT', 'pause');
    if (!check('NUM') && !check('MINUS') && !check('PLUS')) {
      const t = peek();
      throw new CompileError(`pause expects a number, got ${t.type}`, t.line, t.col);
    }
    const seconds = parseNumber();
    if (seconds <= 0) {
      throw new CompileError('pause seconds must be greater than 0', ln);
    }
    endStmt();
    return { kind: 'pause', seconds, ln };
  }

  function parseAnimate(ln: number): VideoItemNode {
    eat('IDENT', 'animate');
    eat('LC');
    skipNL();
    const to: Record<string, number> = {};
    while (!check('RC') && !check('EOF')) {
      skipNL();
      if (check('RC') || check('EOF')) break;
      const key = eatIdent();
      eat('COLON');
      if (!check('NUM') && !check('MINUS') && !check('PLUS')) {
        const t = peek();
        throw new CompileError(
          `animate value must be a number, got ${t.type} "${t.raw}"`,
          t.line,
          t.col
        );
      }
      to[key] = parseNumber();
      if (check('COMMA')) pos++;
      skipNL();
    }
    eat('RC');

    let dur = 1000;
    let ease: 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' = 'easeInOut';

    if (check('LC')) {
      eat('LC');
      skipNL();
      while (!check('RC') && !check('EOF')) {
        skipNL();
        if (check('RC') || check('EOF')) break;
        const prop = eatIdent();
        eat('COLON');
        if (prop === 'dur') {
          if (!check('NUM') && !check('MINUS') && !check('PLUS')) {
            const t = peek();
            throw new CompileError(`dur must be a number, got ${t.type}`, t.line, t.col);
          }
          dur = parseNumber();
          if (dur <= 0) {
            throw new CompileError('dur must be greater than 0', ln);
          }
        } else if (prop === 'ease') {
          let easeStr: string;
          if (check('STR')) {
            easeStr = eatStr();
          } else if (check('IDENT')) {
            easeStr = eatIdent();
          } else {
            const t = peek();
            throw new CompileError(`expected ease name, got ${t.type}`, t.line, t.col);
          }
          if (
            easeStr !== 'linear' &&
            easeStr !== 'easeIn' &&
            easeStr !== 'easeOut' &&
            easeStr !== 'easeInOut'
          ) {
            throw new CompileError(
              `ease must be one of linear, easeIn, easeOut, easeInOut, got "${easeStr}"`,
              ln
            );
          }
          ease = easeStr;
        } else {
          throw new CompileError(`unknown animate property "${prop}"`, ln);
        }
        if (check('COMMA')) pos++;
        skipNL();
      }
      eat('RC');
    }
    endStmt();
    return { kind: 'animate', to, dur, ease, ln };
  }

  function parseSet(ln: number): VideoItemNode {
    eat('IDENT', 'set');
    eat('LC');
    skipNL();
    const values: Record<string, number | boolean | string> = {};
    while (!check('RC') && !check('EOF')) {
      skipNL();
      if (check('RC') || check('EOF')) break;
      const key = eatIdent();
      eat('COLON');
      values[key] = parseLiteralValue();
      if (check('COMMA')) pos++;
      skipNL();
    }
    eat('RC');
    endStmt();
    return { kind: 'set', values, ln };
  }

  function parseScreen(ln: number): ScreenStmt {
    eat('IDENT', 'screen');
    const title = eatStr();
    eat('LC');
    skipNL();
    let say: string | undefined = undefined;
    const items: VideoItemNode[] = [];
    while (!check('RC') && !check('EOF')) {
      skipNL();
      if (check('RC') || check('EOF')) break;
      if (at('say')) {
        const sln = peek().line;
        if (say !== undefined) {
          throw new CompileError('a screen can have at most one say', sln);
        }
        eatIdent();
        eat('COLON');
        say = eatStr();
        endStmt();
      } else if (check('PROSE')) {
        const t = peek();
        pos++;
        const parts = splitParts(t.raw, t.line);
        items.push({ kind: 'line', size: 'text', parts, ln: t.line });
        skipNL();
      } else if (check('BIG')) {
        const t = peek();
        pos++;
        const parts = splitParts(t.raw, t.line);
        items.push({ kind: 'line', size: 'big', parts, ln: t.line });
        skipNL();
      } else if (at('set')) {
        items.push(parseSet(peek().line));
        skipNL();
      } else if (at('animate')) {
        items.push(parseAnimate(peek().line));
        skipNL();
      } else if (at('pause')) {
        items.push(parsePause(peek().line));
        skipNL();
      } else {
        const t = peek();
        throw new CompileError(`unexpected item in screen: ${t.type} "${t.raw}"`, t.line, t.col);
      }
    }
    eat('RC');
    return { k: 'screen', title, say, items, ln };
  }

  function parseShot(ln: number): ShotStmt {
    eat('IDENT', 'shot');
    const title = eatStr();
    eat('LC');
    skipNL();
    const props: PropMap = new Map();
    let scene: Stmt | undefined = undefined;
    let enter: { kind: 'zoom'; x: number; y: number; ln: number } | undefined = undefined;
    const screens: ScreenStmt[] = [];
    while (!check('RC') && !check('EOF')) {
      skipNL();
      if (check('RC') || check('EOF')) break;
      if (at('scene')) {
        const sln = peek().line;
        if (scene) {
          throw new CompileError('a shot can have at most one scene', sln);
        }
        scene = parseScene(sln);
        skipNL();
      } else if (at('screen')) {
        screens.push(parseScreen(peek().line));
        skipNL();
      } else if (at('enter')) {
        const eln = peek().line;
        if (enter) {
          throw new CompileError('a shot can have at most one enter', eln);
        }
        eatIdent();
        eat('COLON');
        const fn = eatIdent();
        if (fn !== 'zoom') {
          throw new CompileError(`expected zoom, got "${fn}"`, eln);
        }
        eat('LP');
        const x = parseNumber();
        eat('COMMA');
        const y = parseNumber();
        eat('RP');
        enter = { kind: 'zoom', x, y, ln: eln };
        endStmt();
      } else if (check('IDENT')) {
        const t = peek();
        const key = eatIdent();
        if (!SHOT_PROPS.has(key)) {
          throw new CompileError(`unknown shot property "${key}"`, t.line, t.col);
        }
        eat('COLON');
        props.set(key, parseExpr());
        endStmt();
      } else {
        const t = peek();
        throw new CompileError(
          `expected screen, scene, or shot property, got ${t.type}`,
          t.line,
          t.col
        );
      }
    }
    eat('RC');
    return { k: 'shot', title, props, scene, enter, screens, ln };
  }

  function parseVideo(ln: number): Stmt {
    eat('IDENT', 'video');
    const slug = eatStr();
    eat('LC');
    skipNL();
    const props: PropMap = new Map();
    const shots: ShotStmt[] = [];
    while (!check('RC') && !check('EOF')) {
      skipNL();
      if (check('RC') || check('EOF')) break;
      if (at('shot')) {
        shots.push(parseShot(peek().line));
        skipNL();
      } else if (check('IDENT')) {
        const t = peek();
        const key = eatIdent();
        if (!VIDEO_PROPS.has(key)) {
          throw new CompileError(`unknown video property "${key}"`, t.line, t.col);
        }
        eat('COLON');
        props.set(key, parseExpr());
        endStmt();
      } else {
        const t = peek();
        throw new CompileError(`expected a shot or video property, got ${t.type}`, t.line, t.col);
      }
    }
    eat('RC');
    return { k: 'video', slug, props, shots, ln };
  }

  function parseLesson(ln: number): Stmt {
    eat('IDENT', 'lesson');
    const title = eatStr();
    eat('LC');
    skipNL();
    const props: PropMap = new Map();
    const slides: SlideStmt[] = [];
    const defs: Extract<Stmt, { k: 'def' }>[] = [];
    const roles: { name: string; color: string; ln: number }[] = [];
    const terms: { key: string; label: string; text: string; ln: number }[] = [];
    while (!check('RC') && !check('EOF')) {
      skipNL();
      if (check('RC') || check('EOF')) break;
      if (at('role')) {
        const rln = peek().line;
        pos++;
        const name = eatIdent();
        eat('ASSIGN');
        const color = eatIdent();
        roles.push({ name, color, ln: rln });
        endStmt();
      } else if (at('term')) {
        terms.push(parseTerm(peek().line));
      } else if (at('slide')) {
        slides.push(parseSlide(peek().line));
        skipNL();
      } else if (at('def')) {
        defs.push(parseDef(peek().line) as Extract<Stmt, { k: 'def' }>);
        skipNL();
      } else if (check('IDENT')) {
        const t = peek();
        const key = eatIdent();
        if (!LESSON_PROPS.has(key)) {
          throw new CompileError(`unknown lesson property "${key}"`, t.line, t.col);
        }
        eat('COLON');
        props.set(key, parseExpr());
        endStmt();
      } else {
        const t = peek();
        throw new CompileError(`expected a slide or lesson property, got ${t.type}`, t.line, t.col);
      }
    }
    eat('RC');
    return { k: 'lesson', title, props, slides, defs, roles, terms, ln };
  }

  const LESSON_PROPS = new Set([
    'course',
    'skills',
    'requires',
    'unit',
    'difficulty',
    'icon',
    'summary',
    'kind',
  ]);

  const SLIDE_PROPS = new Set(['cat', 'id', 'skill', 'hidden', 'beat', 'then']);
  const CALLOUTS = new Set(['definition', 'trap', 'tip', 'note', 'more']);

  function parseSlide(ln: number): SlideStmt {
    eat('IDENT', 'slide');
    const title = eatStr();
    eat('LC');
    skipNL();
    const props: PropMap = new Map();
    const items: Stmt[] = [];
    while (!check('RC') && !check('EOF')) {
      skipNL();
      if (check('RC') || check('EOF')) break;
      if (check('PROSE')) {
        items.push(parseProse());
      } else if (at('scene')) {
        items.push(parseScene(peek().line));
        skipNL();
      } else if (CALLOUTS.has(peek().raw) && check('IDENT')) {
        items.push(parseCallout(peek().line));
      } else if (at('law')) {
        items.push(parseLaw(peek().line));
      } else if (at('worked')) {
        items.push(parseWorked(peek().line));
      } else if (at('goal')) {
        items.push(parseGoal(peek().line));
      } else if (at('quiz')) {
        items.push(parseQuiz(peek().line));
      } else if (at('numeric')) {
        items.push(parseNumeric(peek().line));
      } else if (at('build')) {
        items.push(parseBuild(peek().line));
      } else if (at('hotspot')) {
        items.push(parseHotspot(peek().line));
      } else if (at('sketch')) {
        items.push(parseSketch(peek().line));
      } else if (at('match')) {
        items.push(parseMatch(peek().line));
      } else if (at('order')) {
        items.push(parseOrder(peek().line));
      } else if (at('sort')) {
        items.push(parseSort(peek().line));
      } else if (at('moves')) {
        items.push(parseMoves(peek().line));
      } else if (at('table')) {
        items.push(parseTable(peek().line));
      } else if (at('essay')) {
        items.push(parseEssay(peek().line));
      } else if (check('IDENT') && SLIDE_PROPS.has(peek().raw)) {
        const key = eatIdent();
        eat('COLON');
        props.set(key, parseExpr());
        endStmt();
      } else {
        const t = peek();
        const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
        throw new CompileError(`unexpected ${what} in slide`, t.line, t.col);
      }
    }
    eat('RC');
    return { k: 'slide', title, props, items, ln };
  }

  function parseProse(): Stmt {
    const ln = peek().line;
    const parts: string[] = [];
    while (check('PROSE')) {
      parts.push(peek().raw);
      pos++;
      skipNL();
    }
    return { k: 'prose', text: parts.join('\n'), ln };
  }

  function parseCallout(ln: number): Stmt {
    const tone = eatIdent() as CalloutTone;
    const title = check('STR') || check('FSTR') ? eatStr() : null;
    eat('LC');
    skipNL();
    const props: PropMap = new Map();
    const parts: string[] = [];
    while (!check('RC') && !check('EOF')) {
      if (check('PROSE')) {
        parts.push(peek().raw);
        pos++;
        skipNL();
      } else if (check('IDENT') && peek().raw === 'source') {
        eatIdent();
        eat('COLON');
        props.set('source', parseExpr());
        endStmt();
      } else {
        const t = peek();
        const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
        throw new CompileError(
          `unexpected ${what} in ${tone}; it holds > lines and an optional source:`,
          t.line,
          t.col
        );
      }
    }
    eat('RC');
    skipNL();
    return { k: 'callout', tone, title, props, text: parts.join('\n'), ln };
  }

  function parseTerm(ln: number) {
    pos++;
    const key = eatIdent();
    const label = eatStr();
    eat('LC');
    skipNL();
    const parts: string[] = [];
    while (!check('RC') && !check('EOF')) {
      if (!check('PROSE')) {
        const t = peek();
        const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
        throw new CompileError(
          `unexpected ${what} in term; it holds > lines saying what the word means`,
          t.line,
          t.col
        );
      }
      parts.push(peek().raw);
      pos++;
      skipNL();
    }
    eat('RC');
    skipNL();
    return { key, label, text: parts.join('\n'), ln };
  }

  function parseLaw(ln: number): Stmt {
    eat('IDENT', 'law');
    const name = eatStr();
    eat('LC');
    skipNL();
    const props: PropMap = new Map();
    const parts: string[] = [];
    while (!check('RC') && !check('EOF')) {
      if (check('PROSE')) {
        parts.push(peek().raw);
        pos++;
        skipNL();
      } else if (check('IDENT') && (peek().raw === 'tex' || peek().raw === 'units')) {
        const key = eatIdent();
        eat('COLON');
        props.set(key, parseExpr());
        endStmt();
      } else {
        const t = peek();
        const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
        throw new CompileError(
          `unexpected ${what} in law; it holds tex:, an optional units: and > lines`,
          t.line,
          t.col
        );
      }
    }
    eat('RC');
    skipNL();
    return { k: 'law', name, props, text: parts.join('\n'), ln };
  }

  function unexpectedIn(where: string, holds: string): never {
    const t = peek();
    const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
    throw new CompileError(`unexpected ${what} in ${where}; it holds ${holds}`, t.line, t.col);
  }

  function parseWorked(ln: number): WorkedStmt {
    eat('IDENT', 'worked');
    const title = check('STR') ? eatStr() : null;
    eat('LC');
    skipNL();
    const steps: WorkedStep[] = [];
    const parts: string[] = [];
    while (!check('RC') && !check('EOF')) {
      if (check('PROSE')) {
        parts.push(peek().raw);
        pos++;
        skipNL();
      } else if (at('step')) {
        if (parts.length)
          throw new CompileError(
            'the > lines close the solution, so they go after the last step',
            peek().line,
            peek().col
          );
        steps.push(parseWorkedStep(true));
      } else unexpectedIn('worked', 'step lines, then optional > lines');
    }
    eat('RC');
    skipNL();
    return { k: 'worked', title, steps, text: parts.join('\n'), ln };
  }

  function parseWorkedStep(canNest: boolean): WorkedStep {
    const ln = peek().line;
    eat('IDENT', 'step');
    const tex = eatStr();
    let why: string | null = null;
    let detail: WorkedStep[] | null = null;
    if (check('LC')) {
      pos++;
      skipNL();
      while (!check('RC') && !check('EOF')) {
        const t = peek();
        if (at('why')) {
          if (why !== null) throw new CompileError('this step already has a why:', t.line, t.col);
          pos++;
          eat('COLON');
          why = eatStr();
        } else if (at('detail')) {
          if (!canNest)
            throw new CompileError(
              'a step inside detail cannot have its own detail, keep it to one level',
              t.line,
              t.col
            );
          if (detail) throw new CompileError('this step already has a detail', t.line, t.col);
          pos++;
          eat('LC');
          skipNL();
          detail = [];
          while (!check('RC') && !check('EOF')) {
            if (!at('step')) unexpectedIn('detail', 'step lines');
            detail.push(parseWorkedStep(false));
          }
          eat('RC');
        } else unexpectedIn('step', 'why: and an optional detail { ... }');
        if (check('COMMA')) pos++;
        skipNL();
      }
      eat('RC');
    }
    endStmt();
    return { tex, why, detail, ln };
  }

  function parseGoal(ln: number): Stmt {
    eat('IDENT', 'goal');
    const prompt = eatStr();
    const props = parsePropsBlock();
    endStmt();
    return { k: 'goal', prompt, props, ln };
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

  // ask / hint / skill / ! lines are shared by every exercise kind. returns
  // true if it consumed a common line, false if the caller should handle it.
  function parseCommonLine(common: ExerciseCommon): boolean {
    if (at('ask')) {
      pos++;
      common.ask = eatStr();
      endStmt();
      return true;
    }
    if (at('hint')) {
      pos++;
      common.hints.push(eatStr());
      endStmt();
      return true;
    }
    if (at('skill')) {
      pos++;
      eat('COLON');
      common.skill = eatStr();
      endStmt();
      return true;
    }
    if (at('expect')) {
      const ln = peek().line;
      pos++;
      eat('COLON');
      common.expect = { expr: parseExpr(), ln };
      endStmt();
      return true;
    }
    if (at('reading')) {
      const ln = peek().line;
      pos++;
      eat('COLON');
      common.reading = { expr: parseExpr(), ln };
      endStmt();
      return true;
    }
    if (at('showme') || at('dur')) {
      const key = peek().raw as 'showme' | 'dur';
      const ln = peek().line;
      pos++;
      eat('COLON');
      common[key] = { expr: parseExpr(), ln };
      endStmt();
      return true;
    }
    if (at('after')) {
      const ln = peek().line;
      pos++;
      eat('COLON');
      if (at('goals')) {
        pos++;
        common.after = { on: 'goals', ln };
      } else if (check('NUM')) {
        common.after = { on: Number(peek().raw), ln };
        pos++;
      } else {
        const t = peek();
        throw new CompileError('after: takes goals or a timeline step number', t.line, t.col);
      }
      endStmt();
      return true;
    }
    if (at('onwrong')) {
      pos++;
      eat('COLON');
      const target = eatStr();
      let retry = false;
      if (at('retry')) {
        pos++;
        retry = true;
      }
      common.onwrong = { slide: target, retry };
      endStmt();
      return true;
    }
    if (at('worked')) {
      const t = peek();
      if (common.stuck)
        throw new CompileError('this exercise already has its worked ladder', t.line, t.col);
      common.stuck = parseWorked(t.line);
      return true;
    }
    if (check('BANG')) {
      pos++;
      common.explanation = eatStr();
      endStmt();
      return true;
    }
    return false;
  }

  function parseQuiz(ln: number): Stmt {
    eat('IDENT', 'quiz');
    eat('LC');
    skipNL();
    const options: QuizOption[] = [];
    const common: ExerciseCommon = { ask: '', hints: [] };
    while (!check('RC') && !check('EOF')) {
      if (parseCommonLine(common)) continue;
      if (check('MINUS') || check('STAR')) {
        const correct = check('STAR');
        pos++;
        const text = eatStr();
        let why: string | undefined;
        let onwrong: Branch | undefined;
        let value: Expr | undefined;
        if (check('LC')) {
          const optLine = peek().line;
          const p = parsePropsBlock();
          const v = p.get('value');
          if (v !== undefined) {
            if (v === true) throw new CompileError('value: on an option needs a number', optLine);
            value = v;
          }
          const w = p.get('why');
          if (w && w !== true && w.k === 'str') why = w.v;
          const o = p.get('onwrong');
          if (o !== undefined) {
            if (o === true || o.k !== 'str')
              throw new CompileError('onwrong: on an option needs a slide id string', optLine);
            onwrong = { slide: o.v, retry: p.get('retry') === true };
          } else if (p.has('retry')) {
            throw new CompileError('retry only means something next to onwrong:', optLine);
          }
        }
        options.push({ text, correct, why, ...(onwrong && { onwrong }), ...(value && { value }) });
        endStmt();
      } else {
        const t = peek();
        const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
        throw new CompileError(`unexpected ${what} in quiz — use ask/-/*/!/hint`, t.line, t.col);
      }
    }
    eat('RC');
    return { k: 'quiz', options, common, ln };
  }

  function parseMoveOptions(): QuizOption[] {
    eat('LC');
    skipNL();
    const options: QuizOption[] = [];
    while (!check('RC') && !check('EOF')) {
      if (!check('MINUS') && !check('STAR')) {
        const t = peek();
        throw new CompileError(
          'a move lists its choices as * "right" and - "wrong"',
          t.line,
          t.col
        );
      }
      const correct = check('STAR');
      pos++;
      const text = eatStr();
      let why: string | undefined;
      if (check('LC')) {
        const w = parsePropsBlock().get('why');
        if (w && w !== true && w.k === 'str') why = w.v;
      }
      options.push({ text, correct, why });
      endStmt();
    }
    eat('RC');
    return options;
  }

  function parseMoves(ln: number): Stmt {
    eat('IDENT', 'moves');
    eat('LC');
    skipNL();
    let start: string | null = null;
    const steps: { result: string; options: QuizOption[]; ln: number }[] = [];
    const common: ExerciseCommon = { ask: '', hints: [] };
    while (!check('RC') && !check('EOF')) {
      if (parseCommonLine(common)) continue;
      if (at('from')) {
        pos++;
        start = eatStr();
        endStmt();
      } else if (at('move')) {
        const mln = peek().line;
        pos++;
        const result = eatStr();
        steps.push({ result, options: parseMoveOptions(), ln: mln });
        skipNL();
      } else {
        const t = peek();
        const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
        throw new CompileError(
          `unexpected ${what} in moves - use ask/from/move/hint/!`,
          t.line,
          t.col
        );
      }
    }
    eat('RC');
    return { k: 'moves', start, steps, common, ln };
  }

  function parseWrong(): WrongAnswer {
    const wln = peek().line;
    pos++;
    let entry: WrongAnswer;
    if (at('expr') && tokens[pos + 1]?.type === 'STR') {
      pos++;
      entry = { expr: eatStr(), ln: wln };
    } else entry = { value: parseOr(), ln: wln };
    if (check('STR')) entry.why = eatStr();
    if (check('ARROW')) {
      pos++;
      const slide = eatStr();
      let retry = false;
      if (at('retry')) {
        pos++;
        retry = true;
      }
      entry.onwrong = { slide, retry };
    }
    if (!entry.why && !entry.onwrong)
      throw new CompileError('wrong <value> needs a "why" or a -> "detour-id"', wln);
    return entry;
  }

  function parseNumeric(ln: number): Stmt {
    eat('IDENT', 'numeric');
    eat('LC');
    skipNL();
    const answers: Expr[] = [];
    let tolerance: Expr | null = null;
    let relTolerance: number | null = null;
    let unit: string | null = null;
    const wrong: WrongAnswer[] = [];
    const vary: { name: string; values: Expr; ln: number }[] = [];
    const common: ExerciseCommon = { ask: '', hints: [] };
    while (!check('RC') && !check('EOF')) {
      if (parseCommonLine(common)) continue;
      if (at('vary')) {
        const vln = peek().line;
        pos++;
        const name = eatIdent();
        eat('IDENT', 'in');
        vary.push({ name, values: parseExpr(), ln: vln });
        endStmt();
      } else if (at('wrong')) {
        wrong.push(parseWrong());
        endStmt();
      } else if (at('answer')) {
        pos++;
        eat('COLON');
        answers.push(parseExpr()); // any listed value is accepted
        endStmt();
      } else if (at('tolerance')) {
        pos++;
        eat('COLON');
        const after = tokens[pos + 2]?.type;
        if (check('NUM') && tokens[pos + 1].type === 'PCT' && (after === 'NL' || after === 'RC')) {
          relTolerance = Number(eat('NUM').raw) / 100;
          pos++;
        } else tolerance = parseExpr();
        endStmt();
      } else if (at('unit')) {
        pos++;
        eat('COLON');
        unit = eatStr();
        endStmt();
      } else {
        const t = peek();
        const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
        throw new CompileError(
          `unexpected ${what} in numeric - use ask/answer/vary/wrong/tolerance/unit/hint/!`,
          t.line,
          t.col
        );
      }
    }
    eat('RC');
    return { k: 'numeric', answers, tolerance, relTolerance, unit, wrong, vary, common, ln };
  }

  function parseBuild(ln: number): Stmt {
    eat('IDENT', 'build');
    eat('LC');
    skipNL();
    const bank: string[] = [];
    const answers: string[][] = [];
    let slots: number | null = null;
    let template: string | null = null;
    let reusable = false;
    const misses: { token: string; why: string; ln: number }[] = [];
    const common: ExerciseCommon = { ask: '', hints: [] };
    while (!check('RC') && !check('EOF')) {
      if (parseCommonLine(common)) continue;
      if (at('miss')) {
        const line = peek().line;
        pos++;
        const token = eatStr();
        misses.push({ token, why: eatStr(), ln: line });
        endStmt();
      } else if (at('bank')) {
        pos++;
        eat('COLON');
        bank.push(...parseStrList());
        endStmt();
      } else if (at('answer')) {
        pos++;
        eat('COLON');
        answers.push(parseStrList());
        endStmt();
      } else if (at('slots')) {
        pos++;
        eat('COLON');
        slots = parseFloat(eat('NUM').raw);
        endStmt();
      } else if (at('template')) {
        pos++;
        eat('COLON');
        template = eatStr();
        endStmt();
      } else if (at('reusable')) {
        pos++;
        reusable = true;
        endStmt();
      } else {
        const t = peek();
        const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
        throw new CompileError(
          `unexpected ${what} in build — use ask/bank/answer/slots/template/reusable/miss/hint/!`,
          t.line,
          t.col
        );
      }
    }
    eat('RC');
    return { k: 'build', bank, answers, slots, template, reusable, misses, common, ln };
  }

  function parseHotspot(ln: number): Stmt {
    eat('IDENT', 'hotspot');
    eat('LC');
    skipNL();
    let target: HotspotTarget | null = null;
    let miss: string | null = null;
    const common: ExerciseCommon = { ask: '', hints: [] };
    while (!check('RC') && !check('EOF')) {
      if (parseCommonLine(common)) continue;
      if (at('target')) {
        pos++;
        if (target) throw new CompileError('hotspot can have only one target', peek().line);
        if (!at('rect') && !at('circle')) {
          const t = peek();
          throw new CompileError('target needs a shape — "rect" or "circle"', t.line, t.col);
        }
        const kind = eatIdent() as 'rect' | 'circle';
        const shapePos = parseExpr();
        const props = parsePropsBlock();
        target = { kind, pos: shapePos, props };
        endStmt();
      } else if (at('miss')) {
        pos++;
        miss = eatStr();
        endStmt();
      } else {
        const t = peek();
        const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
        throw new CompileError(
          `unexpected ${what} in hotspot — use ask/target/miss/hint/!`,
          t.line,
          t.col
        );
      }
    }
    eat('RC');
    return { k: 'hotspot', target, miss, common, ln };
  }

  function parseSketch(ln: number): Stmt {
    eat('IDENT', 'sketch');
    if (!at('curve') && !at('points') && !at('line')) {
      const t = peek();
      throw new CompileError('sketch needs a mode — "curve", "points", or "line"', t.line, t.col);
    }
    const mode = eatIdent() as 'curve' | 'points' | 'line';
    eat('LC');
    skipNL();
    const near: Expr[] = [];
    let through: Expr | null = null;
    let slope: Expr | null = null;
    let tol: Expr | null = null;
    let slopeTol: Expr | null = null;
    let follows: Expr | null = null;
    let over: Expr | null = null;
    let overlay = false;
    const common: ExerciseCommon = { ask: '', hints: [] };
    while (!check('RC') && !check('EOF')) {
      if (parseCommonLine(common)) continue;
      if (at('overlay')) {
        pos++;
        overlay = true;
        endStmt();
      } else if (at('follows')) {
        pos++;
        eat('COLON');
        follows = parseExpr();
        endStmt();
      } else if (at('over')) {
        pos++;
        eat('COLON');
        over = parseExpr();
        endStmt();
      } else if (at('near')) {
        pos++;
        near.push(parseExpr());
        endStmt();
      } else if (at('through')) {
        pos++;
        through = parseExpr();
        endStmt();
      } else if (at('slope')) {
        pos++;
        eat('COLON');
        slope = parseExpr();
        endStmt();
      } else if (at('tol')) {
        pos++;
        eat('COLON');
        tol = parseExpr();
        endStmt();
      } else if (at('slopeTol')) {
        pos++;
        eat('COLON');
        slopeTol = parseExpr();
        endStmt();
      } else {
        const t = peek();
        const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
        throw new CompileError(
          `unexpected ${what} in sketch - use ask/near/follows/over/overlay/through/slope/tol/hint/!`,
          t.line,
          t.col
        );
      }
    }
    eat('RC');
    return {
      k: 'sketch',
      mode,
      near,
      through,
      slope,
      tol,
      slopeTol,
      follows,
      over,
      overlay,
      common,
      ln,
    };
  }

  function parseMatch(ln: number): Stmt {
    eat('IDENT', 'match');
    eat('LC');
    skipNL();
    const pairs: [Expr, Expr][] = [];
    const decoys: string[] = [];
    const misses: MatchMiss[] = [];
    const common: ExerciseCommon = { ask: '', hints: [] };
    while (!check('RC') && !check('EOF')) {
      if (parseCommonLine(common)) continue;
      if (at('miss')) {
        const line = peek().line;
        pos++;
        const e = parseExpr();
        if (e.k !== 'arrow' || e.from.k !== 'str' || e.to.k !== 'str')
          throw new CompileError('miss must be "left" -> "right" "why"', line);
        const miss: MatchMiss = { left: e.from.v, right: e.to.v, why: eatStr(), ln: line };
        if (check('ARROW')) {
          pos++;
          const slide = eatStr();
          let retry = false;
          if (at('retry')) {
            pos++;
            retry = true;
          }
          miss.onwrong = { slide, retry };
        }
        misses.push(miss);
        endStmt();
      } else if (at('pair')) {
        pos++;
        const e = parseExpr();
        if (e.k !== 'arrow') throw new CompileError('pair must be "left" -> "right"', ln);
        pairs.push([e.from, e.to]);
        endStmt();
      } else if (at('decoy')) {
        pos++;
        decoys.push(eatStr());
        endStmt();
      } else {
        const t = peek();
        const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
        throw new CompileError(
          `unexpected ${what} in match — use ask/pair/decoy/miss/hint/!`,
          t.line,
          t.col
        );
      }
    }
    eat('RC');
    return { k: 'match', pairs, decoys, misses, common, ln };
  }

  function parseOrder(ln: number): Stmt {
    eat('IDENT', 'order');
    eat('LC');
    skipNL();
    const orderItems: string[] = [];
    const decoys: string[] = [];
    const common: ExerciseCommon = { ask: '', hints: [] };
    while (!check('RC') && !check('EOF')) {
      if (parseCommonLine(common)) continue;
      if (at('item')) {
        pos++;
        orderItems.push(eatStr());
        endStmt();
      } else if (at('decoy')) {
        pos++;
        decoys.push(eatStr());
        endStmt();
      } else {
        const t = peek();
        const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
        throw new CompileError(
          `unexpected ${what} in order - use ask/item/decoy/hint/!`,
          t.line,
          t.col
        );
      }
    }
    eat('RC');
    return { k: 'order', items: orderItems, decoys, common, ln };
  }

  function parseEssay(ln: number): Stmt {
    eat('IDENT', 'essay');
    eat('LC');
    skipNL();
    const parts: string[] = [];
    const common: ExerciseCommon = { ask: '', hints: [] };
    while (!check('RC') && !check('EOF')) {
      if (parseCommonLine(common)) continue;
      if (check('PROSE')) {
        parts.push(peek().raw);
        pos++;
        skipNL();
      } else {
        const t = peek();
        const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
        throw new CompileError(
          `unexpected ${what} in essay - use ask, > lines for the model answer, hint and !`,
          t.line,
          t.col
        );
      }
    }
    eat('RC');
    return { k: 'essay', model: parts.join('\n'), common, ln };
  }

  function parseSort(ln: number): Stmt {
    eat('IDENT', 'sort');
    eat('LC');
    skipNL();
    const bins: { label: string; items: string[] }[] = [];
    const common: ExerciseCommon = { ask: '', hints: [] };
    while (!check('RC') && !check('EOF')) {
      if (parseCommonLine(common)) continue;
      if (at('bin')) {
        pos++;
        const label = eatStr();
        eat('COLON');
        bins.push({ label, items: parseStrList() });
        endStmt();
      } else {
        const t = peek();
        const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
        throw new CompileError(`unexpected ${what} in sort - use ask/bin/hint/!`, t.line, t.col);
      }
    }
    eat('RC');
    return { k: 'sort', bins, common, ln };
  }

  function parseTable(ln: number): Stmt {
    eat('IDENT', 'table');
    eat('LC');
    skipNL();
    let header: string[] | null = null;
    let rowLabels: string[] | null = null;
    const rows: TableCell[][] = [];
    let vector: 'tuple' | 'ijk' | null = null;
    let tolerance: Expr | null = null;
    const common: ExerciseCommon = { ask: '', hints: [] };
    while (!check('RC') && !check('EOF')) {
      if (parseCommonLine(common)) continue;
      if (at('header')) {
        pos++;
        eat('COLON');
        header = parseStrList();
        endStmt();
      } else if (at('rows')) {
        pos++;
        eat('COLON');
        rowLabels = parseStrList();
        endStmt();
      } else if (at('row') || at('vector')) {
        if (at('vector')) {
          pos++;
          vector = 'tuple';
          if (at('ijk')) {
            pos++;
            vector = 'ijk';
          }
        } else pos++;
        eat('COLON');
        const cells: TableCell[] = [parseTableCell()];
        while (check('COMMA')) {
          pos++;
          cells.push(parseTableCell());
        }
        rows.push(cells);
        endStmt();
      } else if (at('tolerance')) {
        pos++;
        eat('COLON');
        tolerance = parseExpr();
        endStmt();
      } else {
        const t = peek();
        const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
        throw new CompileError(
          `unexpected ${what} in table — use ask/header/rows/row/vector/tolerance/hint/!`,
          t.line,
          t.col
        );
      }
    }
    eat('RC');
    return { k: 'table', header, rowLabels, rows, vector, tolerance, common, ln };
  }

  function parseTableCell(): TableCell {
    const ln = peek().line;
    const expr = parseExpr();
    const wrong: WrongAnswer[] = [];
    if (check('LC')) {
      pos++;
      skipNL();
      while (!check('RC') && !check('EOF')) {
        if (!at('wrong')) {
          const t = peek();
          const what = t.type === 'IDENT' ? `"${t.raw}"` : t.type;
          throw new CompileError(
            `unexpected ${what} after a blank, only wrong lines go in its braces`,
            t.line,
            t.col
          );
        }
        wrong.push(parseWrong());
        endStmt();
      }
      eat('RC');
    }
    return { expr, wrong, ln };
  }

  function parseParam(ln: number): Stmt {
    eat('IDENT', 'param');
    const name = eatIdent();
    eat('ASSIGN');
    const init = parseExpr();
    const props = parsePropsBlock();
    endStmt();
    return { k: 'param', name, init, props, ln };
  }

  function parseBoolDecl(ln: number): Stmt {
    eat('IDENT', 'bool');
    const name = eatIdent();
    eat('ASSIGN');
    const init = parseExpr();
    endStmt();
    return { k: 'bool_d', name, init, ln };
  }

  function parseChoice(ln: number): Stmt {
    eat('IDENT', 'choice');
    const name = eatIdent();
    eat('ASSIGN');
    const init = parseExpr();
    const props = parsePropsBlock();
    endStmt();
    return { k: 'choice_d', name, init, props, ln };
  }

  function parseLet(ln: number): Stmt {
    eat('IDENT', 'let');
    const name = eatIdent();
    eat('ASSIGN');
    const value = parseExpr();
    endStmt();
    return { k: 'let', name, value, ln };
  }

  function parseDef(ln: number): Stmt {
    eat('IDENT', 'def');
    const name = eatIdent();
    eat('LP');
    const params: string[] = [];
    while (!check('RP') && !check('EOF')) {
      params.push(eatIdent());
      if (!check('RP')) eat('COMMA');
    }
    eat('RP');
    const body = parseBraceBlock();
    return { k: 'def', name, params, body, ln };
  }

  function parseFor(ln: number): Stmt {
    eat('IDENT', 'for');
    const varName = eatIdent();
    eat('IDENT', 'in');
    eat('IDENT', 'range');
    eat('LP');
    const start = parseExpr();
    eat('COMMA');
    const end = parseExpr();
    let step: Expr | null = null;
    if (check('COMMA')) {
      pos++;
      step = parseExpr();
    }
    eat('RP');
    const body = parseBraceBlock();
    return { k: 'for_s', var: varName, start, end, step, body, ln };
  }

  function parseRepeat(ln: number): Stmt {
    eat('IDENT', 'repeat');
    const varName = eatIdent();
    eat('IDENT', 'in');
    eat('IDENT', 'range');
    eat('LP');
    const start = parseExpr();
    eat('COMMA');
    const count = parseExpr();
    eat('RP');
    const body = parseBraceBlock();
    return { k: 'repeat_s', var: varName, start, count, body, ln };
  }

  function parseIf(ln: number): Stmt {
    const cases: IfCase[] = [];
    let elseBody: Stmt[] | null = null;

    eat('IDENT', 'if');
    const cond = parseOr();
    cases.push({ cond, body: parseBraceBlock() });

    while (true) {
      skipNL();
      if (at('elif')) {
        pos++;
        const c = parseOr();
        cases.push({ cond: c, body: parseBraceBlock() });
      } else if (at('else')) {
        pos++;
        elseBody = parseBraceBlock();
        break;
      } else break;
    }
    return { k: 'if_s', cases, elseBody, ln };
  }

  function parseReveal(ln: number): Stmt {
    eat('IDENT', 'reveal');
    const body = parseBraceBlock();
    return { k: 'reveal', body, ln };
  }

  function parseId(): Expr {
    const t = tokens[pos];
    if (t.type === 'IDENT') {
      pos++;
      return { k: 'id', name: t.raw };
    }
    if (t.type === 'FSTR') {
      pos++;
      return { k: 'str', v: t.raw, fstr: true };
    }
    if (t.type === 'STR') {
      pos++;
      return { k: 'str', v: t.raw, fstr: false };
    }
    throw new CompileError(`expected object id, got ${t.type}`, t.line, t.col);
  }

  function parseCurve(ln: number): Stmt {
    eat('IDENT', 'curve');
    const id = parseId();
    eat('ASSIGN');
    const expr = parseExpr();
    const props = parsePropsBlock();
    endStmt();
    return { k: 'curve', id, expr, props, ln };
  }

  // same shape as curve: area <id> = <upper expr> { from, to, lower, opacity, ... }
  function parseArea(ln: number): Stmt {
    eat('IDENT', 'area');
    const id = parseId();
    eat('ASSIGN');
    const expr = parseExpr();
    const props = parsePropsBlock();
    endStmt();
    return { k: 'area', id, expr, props, ln };
  }

  function parsePoint(ln: number): Stmt {
    eat('IDENT', 'point');
    const id = parseId();
    let pos_: Expr | null = null;
    if (check('ASSIGN')) {
      eat('ASSIGN');
      pos_ = parseExpr();
    }
    const props = parsePropsBlock();
    endStmt();
    return { k: 'point', id, pos: pos_, props, ln };
  }

  function parseLine(ln: number): Stmt {
    eat('IDENT', 'line');
    const id = parseId();
    let seg: [Expr, Expr] | null = null;
    if (check('ASSIGN')) {
      eat('ASSIGN');
      const e = parseExpr();
      if (e.k !== 'arrow') throw new CompileError('line segment must be (x1,y1) -> (x2,y2)', ln);
      seg = [e.from, e.to];
    }
    const props = parsePropsBlock();
    endStmt();
    return { k: 'line', id, seg, props, ln };
  }

  function parseLabel(ln: number): Stmt {
    eat('IDENT', 'label');
    let id: Expr | null = null;
    if (check('IDENT') && tokens[pos].raw !== 'at') {
      id = parseId();
    } else if (check('FSTR') || check('STR')) {
      id = parseId();
    }
    eat('IDENT', 'at');
    const at = parseExpr();
    eat('ASSIGN');
    const text = parseExpr();
    const props = parsePropsBlock();
    endStmt();
    return { k: 'label', id, at, text, props, ln };
  }

  function parseRect(ln: number): Stmt {
    eat('IDENT', 'rect');
    const id = parseId();
    eat('ASSIGN');
    const pos_ = parseExpr();
    const props = parsePropsBlock();
    endStmt();
    return { k: 'rect', id, pos: pos_, props, ln };
  }

  function parseCircle(ln: number): Stmt {
    eat('IDENT', 'circle');
    const id = parseId();
    eat('ASSIGN');
    const center = parseExpr();
    const props = parsePropsBlock();
    endStmt();
    return { k: 'circle', id, center, props, ln };
  }

  function parsePolygon(ln: number): Stmt {
    eat('IDENT', 'polygon');
    const id = parseId();
    eat('ASSIGN');
    const listExpr = parseExpr();
    if (listExpr.k !== 'list') throw new CompileError('polygon needs [...] point list', ln);
    const props = parsePropsBlock();
    endStmt();
    return { k: 'polygon', id, pts: listExpr.items, props, ln };
  }

  function parsePoint3(ln: number): Stmt {
    eat('IDENT', 'point3');
    const id = parseId();
    eat('ASSIGN');
    const pos_ = parseExpr();
    const props = parsePropsBlock();
    endStmt();
    return { k: 'point3', id, pos: pos_, props, ln };
  }

  function parseSegment3(ln: number): Stmt {
    eat('IDENT', 'segment3');
    const id = parseId();
    eat('ASSIGN');
    const e = parseExpr();
    if (e.k !== 'arrow') throw new CompileError('segment3 must be (x1,y1,z1) -> (x2,y2,z2)', ln);
    const props = parsePropsBlock();
    endStmt();
    return { k: 'segment3', id, from: e.from, to: e.to, props, ln };
  }

  function parsePolygon3(ln: number): Stmt {
    eat('IDENT', 'polygon3');
    const id = parseId();
    eat('ASSIGN');
    const listExpr = parseExpr();
    if (listExpr.k !== 'list') throw new CompileError('polygon3 needs [...] point list', ln);
    const props = parsePropsBlock();
    endStmt();
    return { k: 'polygon3', id, pts: listExpr.items, props, ln };
  }

  function parsePlane3(ln: number): Stmt {
    eat('IDENT', 'plane3');
    const id = parseId();
    const props = parsePropsBlock();
    endStmt();
    return { k: 'plane3', id, props, ln };
  }

  function parseLabel3(ln: number): Stmt {
    eat('IDENT', 'label3');
    let id: Expr | null = null;
    if (check('IDENT') && tokens[pos].raw !== 'at') {
      id = parseId();
    } else if (check('FSTR') || check('STR')) {
      id = parseId();
    }
    eat('IDENT', 'at');
    const at = parseExpr();
    eat('ASSIGN');
    const text = parseExpr();
    const props = parsePropsBlock();
    endStmt();
    return { k: 'label3', id, at, text, props, ln };
  }

  function parseArc3(ln: number): Stmt {
    eat('IDENT', 'arc3');
    const id = parseId();
    eat('ASSIGN');
    const list = parseExpr();
    const props = parsePropsBlock();
    endStmt();
    return { k: 'arc3', id, pts: list.k === 'list' ? list.items : [], props, ln };
  }

  function parsePart(ln: number): Stmt {
    const kind = eatIdent() as PartKind;
    let id: Expr | null = null;
    if (!check('LP')) {
      id = parseId();
      eat('ASSIGN');
    }
    const pts = [parseOr()];
    while (check('ARROW')) {
      pos++;
      pts.push(parseOr());
    }
    const props = parsePropsBlock();
    endStmt();
    return { k: 'part', kind, id, pts, props, ln };
  }

  function parseVector(ln: number): Stmt {
    eat('IDENT', 'vector');
    const id = parseId();
    eat('ASSIGN');
    const e = parseExpr();
    if (e.k !== 'arrow') throw new CompileError('vector must be (x1,y1) -> (x2,y2)', ln);
    const props = parsePropsBlock();
    endStmt();
    return { k: 'vector', id, from: e.from, to: e.to, props, ln };
  }

  function parseArc(ln: number): Stmt {
    eat('IDENT', 'arc');
    const id = parseId();
    eat('ASSIGN');
    const center = parseExpr();
    const props = parsePropsBlock();
    endStmt();
    return { k: 'arc', id, center, props, ln };
  }

  function parseSpan(ln: number): Stmt {
    const kind = eatIdent() as SpanKind;
    const id = parseId();
    eat('ASSIGN');
    const e = parseExpr();
    if (e.k !== 'arrow') throw new CompileError(`${kind} must be (x1,y1) -> (x2,y2)`, ln);
    const props = parsePropsBlock();
    endStmt();
    return { k: 'span', kind, id, from: e.from, to: e.to, props, ln };
  }

  function parsePointer(ln: number): Stmt {
    eat('IDENT', 'callout');
    let id: Expr | null = null;
    if ((check('IDENT') && tokens[pos].raw !== 'at') || check('FSTR') || check('STR')) {
      id = parseId();
    }
    eat('IDENT', 'at');
    const at = parseExpr();
    eat('ASSIGN');
    const text = parseExpr();
    const props = parsePropsBlock();
    endStmt();
    return { k: 'pointer', id, at, text, props, ln };
  }

  function parseAngle(ln: number): Stmt {
    eat('IDENT', 'angle');
    const id = parseId();
    eat('ASSIGN');
    const list = parseExpr();
    const props = parsePropsBlock();
    endStmt();
    return { k: 'angle', id, pts: list.k === 'list' ? list.items : [], props, ln };
  }

  function parseImage(ln: number): Stmt {
    eat('IDENT', 'image');
    const id = parseId();
    eat('ASSIGN');
    const pos_ = parseExpr();
    const props = parsePropsBlock();
    endStmt();
    return { k: 'image', id, pos: pos_, props, ln };
  }

  function parseGas(ln: number): Stmt {
    eat('IDENT', 'gas');
    const id = parseId();
    if (check('ASSIGN')) {
      eat('ASSIGN');
      const e = parseExpr();
      if (e.k !== 'arrow') throw new CompileError('gas band must be (x1, y1) -> (x2, y2)', ln);
      const props = parsePropsBlock();
      endStmt();
      return { k: 'gas', id, kind: 'band', from: e.from, to: e.to, props, ln };
    }
    if (at('along')) {
      eat('IDENT', 'along');
      const path = parseExpr();
      const props = parsePropsBlock();
      endStmt();
      return { k: 'gas', id, kind: 'loop', path, props, ln };
    }
    const t = peek();
    throw new CompileError(`expected "=" or "along" after gas id, got ${t.type}`, t.line, t.col);
  }

  function parseCut(ln: number): Stmt {
    eat('IDENT', 'cut');
    const id = parseId();
    eat('IDENT', 'on');
    const gasId = parseId();
    eat('IDENT', 'at');
    const x = parseExpr();
    const props = parsePropsBlock();
    endStmt();
    return { k: 'cut', id, gasId, at: x, props, ln };
  }

  function parseSlider(ln: number): Stmt {
    eat('IDENT', 'slider');
    const bind = eatIdent();
    const props = parsePropsBlock();
    endStmt();
    return { k: 'slider', bind, props, ln };
  }

  function parseToggle(ln: number): Stmt {
    eat('IDENT', 'toggle');
    const bind = eatIdent();
    const props = parsePropsBlock();
    endStmt();
    return { k: 'toggle', bind, props, ln };
  }

  function parseStepper(ln: number): Stmt {
    eat('IDENT', 'stepper');
    const bind = eatIdent();
    const props = parsePropsBlock();
    endStmt();
    return { k: 'stepper', bind, props, ln };
  }

  function parsePicker(ln: number): Stmt {
    eat('IDENT', 'picker');
    const bind = eatIdent();
    const props = parsePropsBlock();
    endStmt();
    return { k: 'picker', bind, props, ln };
  }

  function parseButton(ln: number): Stmt {
    eat('IDENT', 'button');
    const label = eatStr();
    const props = parsePropsBlock();
    endStmt();
    return { k: 'button', label, props, ln };
  }

  function parseStep(ln: number): Stmt {
    eat('IDENT', 'step');
    let narrate: string | null = null;
    if (check('STR') || check('FSTR')) narrate = eatStr();
    const props = parsePropsBlock();
    endStmt();
    return { k: 'step', narrate, props, ln };
  }

  function parseMorph(ln: number): Stmt {
    eat('IDENT', 'morph');
    const from = eatIdent();
    eat('ARROW');
    const to = eatIdent();
    const props = parsePropsBlock();
    endStmt();
    return { k: 'morph', from, to, props, ln };
  }

  function parseCallStmt(ln: number): Stmt {
    const fn = eatIdent();
    eat('LP');
    const args: Expr[] = [];
    while (!check('RP') && !check('EOF')) {
      args.push(parseExpr());
      if (!check('RP')) eat('COMMA');
    }
    eat('RP');
    endStmt();
    return { k: 'call_s', fn, args, ln };
  }

  function eatStr(): string {
    const tok = tokens[pos];
    if (tok.type !== 'STR' && tok.type !== 'FSTR') {
      throw new CompileError(`expected string, got ${tok.type}`, tok.line, tok.col);
    }
    pos++;
    return tok.raw;
  }

  function parseFile(): Stmt[] {
    skipNL();
    if (at('lesson')) {
      const lesson = parseLesson(peek().line);
      skipNL();
      if (!check('EOF')) {
        const t = peek();
        throw new CompileError('unexpected content after the lesson block', t.line, t.col);
      }
      return [lesson];
    }
    if (at('video')) {
      const video = parseVideo(peek().line);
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
    const scene = parseScene(peek().line);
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
