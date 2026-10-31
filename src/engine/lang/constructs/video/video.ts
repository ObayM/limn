import type { Stmt, PropMap, ShotStmt, ScreenStmt, VideoItemNode } from '../../ast';
import type { SceneIR } from '@/engine/ir/types';
import { videoSchema, VIDEO_IR_VERSION } from '@/engine/ir/video';
import type { VideoIR } from '@/engine/ir/video';
import { CompileError } from '../../errors';
import { suggest, pStr, pIdOrStr, slug } from '../../emit/helpers';
import { emit } from '../../emit/scene';
import type { ParserCtx } from '../../parse/ctx';
import { parseScene } from '../body/scene';

export function emitVideo(stmts: Stmt[]): VideoIR {
  const root = stmts[0];
  if (!root || root.k !== 'video') throw new CompileError('expected a video block');

  const title = pStr(root.props, 'title');
  if (!title) {
    throw new CompileError('video requires a title', root.ln);
  }

  const lang = pIdOrStr(root.props, 'lang');
  if (lang !== 'ar' && lang !== 'en') {
    throw new CompileError('video requires lang to be "ar" or "en"', root.ln);
  }

  const subject = pIdOrStr(root.props, 'subject');
  if (subject !== 'math' && subject !== 'physics') {
    throw new CompileError('video requires subject to be "math" or "physics"', root.ln);
  }

  const lesson = pStr(root.props, 'lesson');
  if (root.props.has('lesson') && lesson === undefined) {
    throw new CompileError('lesson must be a string', root.ln);
  }

  if (root.shots.length === 0) {
    throw new CompileError('video needs at least one shot', root.ln);
  }

  const shotIds = new Set<string>();
  const shots = root.shots.map((shot, shotIndex) => {
    const explicitId = pStr(shot.props, 'id');
    if (shot.props.has('id') && explicitId === undefined) {
      throw new CompileError('shot id must be a string', shot.ln);
    }
    const id = explicitId ?? `shot-${shotIndex + 1}`;
    if (shotIds.has(id)) {
      throw new CompileError(`two shots with the same id "${id}"`, shot.ln);
    }
    shotIds.add(id);

    if (shotIndex === 0 && shot.enter) {
      throw new CompileError('the first shot has nothing to zoom from', shot.enter.ln);
    }

    if (shot.screens.length === 0) {
      throw new CompileError('shot needs at least one screen', shot.ln);
    }

    let sceneIR: SceneIR | undefined = undefined;
    if (shot.scene) {
      sceneIR = emit([shot.scene]);
    }

    const screens = shot.screens.map((screen) => {
      const items = screen.items.map((item) => {
        if (item.kind === 'set') {
          if (!sceneIR) {
            throw new CompileError('set needs a scene in this shot', item.ln);
          }
          for (const [key, val] of Object.entries(item.values)) {
            if (!(key in sceneIR.state)) {
              throw new CompileError(
                `"${key}" is not declared in this shot's scene${suggest(key, Object.keys(sceneIR.state))}`,
                item.ln
              );
            }
            const stateDef = sceneIR.state[key];
            if (stateDef.type === 'number') {
              if (typeof val !== 'number') {
                throw new CompileError(`"${key}" needs a number`, item.ln);
              }
            } else if (stateDef.type === 'boolean') {
              if (typeof val !== 'boolean') {
                throw new CompileError(`"${key}" needs true or false`, item.ln);
              }
            } else if (stateDef.type === 'enum') {
              if (typeof val !== 'string' || !stateDef.options.includes(val)) {
                throw new CompileError(
                  `"${key}" must be one of ${stateDef.options.join(', ')}${typeof val === 'string' ? suggest(val, stateDef.options) : ''}`,
                  item.ln
                );
              }
            }
          }
          return { kind: 'set' as const, values: item.values };
        } else if (item.kind === 'animate') {
          if (!sceneIR) {
            throw new CompileError('animate needs a scene in this shot', item.ln);
          }
          for (const [key, val] of Object.entries(item.to)) {
            if (!(key in sceneIR.state)) {
              throw new CompileError(
                `"${key}" is not declared in this shot's scene${suggest(key, Object.keys(sceneIR.state))}`,
                item.ln
              );
            }
            const stateDef = sceneIR.state[key];
            if (stateDef.type !== 'number') {
              throw new CompileError(`"${key}" is not a number and cannot be animated`, item.ln);
            }
          }
          return {
            kind: 'animate' as const,
            to: item.to,
            dur: item.dur ?? 1000,
            ease: item.ease ?? 'easeInOut',
          };
        } else if (item.kind === 'line') {
          return {
            kind: 'line' as const,
            size: item.size,
            parts: item.parts,
          };
        }
        return { kind: 'pause' as const, seconds: item.seconds };
      });

      return {
        title: screen.title,
        ...(screen.say !== undefined && { say: screen.say }),
        items,
      };
    });

    return {
      id,
      title: shot.title,
      ...(shot.enter && { enter: { kind: 'zoom' as const, x: shot.enter.x, y: shot.enter.y } }),
      ...(sceneIR && { scene: sceneIR }),
      screens,
    };
  });

  const ir = {
    version: VIDEO_IR_VERSION,
    slug: root.slug,
    title,
    lang,
    subject,
    ...(lesson && { lesson }),
    shots,
  };

  const result = videoSchema.safeParse(ir);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new CompileError(`invalid video IR: ${first.path.join('.')} - ${first.message}`);
  }
  return result.data;
}

export const VIDEO_PROPS = new Set(['title', 'lang', 'subject', 'lesson']);

export const SHOT_PROPS = new Set(['id']);

export function splitParts(text: string, ln: number): string[] {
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

export function parsePause(p: ParserCtx, ln: number): VideoItemNode {
  p.eat('IDENT', 'pause');
  if (!p.check('NUM') && !p.check('MINUS') && !p.check('PLUS')) {
    const t = p.peek();
    throw new CompileError(`pause expects a number, got ${t.type}`, t.line, t.col);
  }
  const seconds = p.parseNumber();
  if (seconds <= 0) {
    throw new CompileError('pause seconds must be greater than 0', ln);
  }
  p.endStmt();
  return { kind: 'pause', seconds, ln };
}

export function parseAnimate(p: ParserCtx, ln: number): VideoItemNode {
  p.eat('IDENT', 'animate');
  p.eat('LC');
  p.skipNL();
  const to: Record<string, number> = {};
  while (!p.check('RC') && !p.check('EOF')) {
    p.skipNL();
    if (p.check('RC') || p.check('EOF')) break;
    const key = p.eatIdent();
    p.eat('COLON');
    if (!p.check('NUM') && !p.check('MINUS') && !p.check('PLUS')) {
      const t = p.peek();
      throw new CompileError(
        `animate value must be a number, got ${t.type} "${t.raw}"`,
        t.line,
        t.col
      );
    }
    to[key] = p.parseNumber();
    if (p.check('COMMA')) p.pos++;
    p.skipNL();
  }
  p.eat('RC');

  let dur = 1000;
  let ease: 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' = 'easeInOut';

  if (p.check('LC')) {
    p.eat('LC');
    p.skipNL();
    while (!p.check('RC') && !p.check('EOF')) {
      p.skipNL();
      if (p.check('RC') || p.check('EOF')) break;
      const prop = p.eatIdent();
      p.eat('COLON');
      if (prop === 'dur') {
        if (!p.check('NUM') && !p.check('MINUS') && !p.check('PLUS')) {
          const t = p.peek();
          throw new CompileError(`dur must be a number, got ${t.type}`, t.line, t.col);
        }
        dur = p.parseNumber();
        if (dur <= 0) {
          throw new CompileError('dur must be greater than 0', ln);
        }
      } else if (prop === 'ease') {
        let easeStr: string;
        if (p.check('STR')) {
          easeStr = p.eatStr();
        } else if (p.check('IDENT')) {
          easeStr = p.eatIdent();
        } else {
          const t = p.peek();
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
      if (p.check('COMMA')) p.pos++;
      p.skipNL();
    }
    p.eat('RC');
  }
  p.endStmt();
  return { kind: 'animate', to, dur, ease, ln };
}

export function parseSet(p: ParserCtx, ln: number): VideoItemNode {
  p.eat('IDENT', 'set');
  p.eat('LC');
  p.skipNL();
  const values: Record<string, number | boolean | string> = {};
  while (!p.check('RC') && !p.check('EOF')) {
    p.skipNL();
    if (p.check('RC') || p.check('EOF')) break;
    const key = p.eatIdent();
    p.eat('COLON');
    values[key] = p.parseLiteralValue();
    if (p.check('COMMA')) p.pos++;
    p.skipNL();
  }
  p.eat('RC');
  p.endStmt();
  return { kind: 'set', values, ln };
}

export function parseScreen(p: ParserCtx, ln: number): ScreenStmt {
  p.eat('IDENT', 'screen');
  const title = p.eatStr();
  p.eat('LC');
  p.skipNL();
  let say: string | undefined = undefined;
  const items: VideoItemNode[] = [];
  while (!p.check('RC') && !p.check('EOF')) {
    p.skipNL();
    if (p.check('RC') || p.check('EOF')) break;
    if (p.at('say')) {
      const sln = p.peek().line;
      if (say !== undefined) {
        throw new CompileError('a screen can have at most one say', sln);
      }
      p.eatIdent();
      p.eat('COLON');
      say = p.eatStr();
      p.endStmt();
    } else if (p.check('PROSE')) {
      const t = p.peek();
      p.pos++;
      const parts = splitParts(t.raw, t.line);
      items.push({ kind: 'line', size: 'text', parts, ln: t.line });
      p.skipNL();
    } else if (p.check('BIG')) {
      const t = p.peek();
      p.pos++;
      const parts = splitParts(t.raw, t.line);
      items.push({ kind: 'line', size: 'big', parts, ln: t.line });
      p.skipNL();
    } else if (p.at('set')) {
      items.push(parseSet(p, p.peek().line));
      p.skipNL();
    } else if (p.at('animate')) {
      items.push(parseAnimate(p, p.peek().line));
      p.skipNL();
    } else if (p.at('pause')) {
      items.push(parsePause(p, p.peek().line));
      p.skipNL();
    } else {
      const t = p.peek();
      throw new CompileError(`unexpected item in screen: ${t.type} "${t.raw}"`, t.line, t.col);
    }
  }
  p.eat('RC');
  return { k: 'screen', title, say, items, ln };
}

export function parseShot(p: ParserCtx, ln: number): ShotStmt {
  p.eat('IDENT', 'shot');
  const title = p.eatStr();
  p.eat('LC');
  p.skipNL();
  const props: PropMap = new Map();
  let scene: Stmt | undefined = undefined;
  let enter: { kind: 'zoom'; x: number; y: number; ln: number } | undefined = undefined;
  const screens: ScreenStmt[] = [];
  while (!p.check('RC') && !p.check('EOF')) {
    p.skipNL();
    if (p.check('RC') || p.check('EOF')) break;
    if (p.at('scene')) {
      const sln = p.peek().line;
      if (scene) {
        throw new CompileError('a shot can have at most one scene', sln);
      }
      scene = parseScene(p, sln);
      p.skipNL();
    } else if (p.at('screen')) {
      screens.push(parseScreen(p, p.peek().line));
      p.skipNL();
    } else if (p.at('enter')) {
      const eln = p.peek().line;
      if (enter) {
        throw new CompileError('a shot can have at most one enter', eln);
      }
      p.eatIdent();
      p.eat('COLON');
      const fn = p.eatIdent();
      if (fn !== 'zoom') {
        throw new CompileError(`expected zoom, got "${fn}"`, eln);
      }
      p.eat('LP');
      const x = p.parseNumber();
      p.eat('COMMA');
      const y = p.parseNumber();
      p.eat('RP');
      enter = { kind: 'zoom', x, y, ln: eln };
      p.endStmt();
    } else if (p.check('IDENT')) {
      const t = p.peek();
      const key = p.eatIdent();
      if (!SHOT_PROPS.has(key)) {
        throw new CompileError(`unknown shot property "${key}"`, t.line, t.col);
      }
      p.eat('COLON');
      props.set(key, p.parseExpr());
      p.endStmt();
    } else {
      const t = p.peek();
      throw new CompileError(
        `expected screen, scene, or shot property, got ${t.type}`,
        t.line,
        t.col
      );
    }
  }
  p.eat('RC');
  return { k: 'shot', title, props, scene, enter, screens, ln };
}

export function parseVideo(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'video');
  const slug = p.eatStr();
  p.eat('LC');
  p.skipNL();
  const props: PropMap = new Map();
  const shots: ShotStmt[] = [];
  while (!p.check('RC') && !p.check('EOF')) {
    p.skipNL();
    if (p.check('RC') || p.check('EOF')) break;
    if (p.at('shot')) {
      shots.push(parseShot(p, p.peek().line));
      p.skipNL();
    } else if (p.check('IDENT')) {
      const t = p.peek();
      const key = p.eatIdent();
      if (!VIDEO_PROPS.has(key)) {
        throw new CompileError(`unknown video property "${key}"`, t.line, t.col);
      }
      p.eat('COLON');
      props.set(key, p.parseExpr());
      p.endStmt();
    } else {
      const t = p.peek();
      throw new CompileError(`expected a shot or video property, got ${t.type}`, t.line, t.col);
    }
  }
  p.eat('RC');
  return { k: 'video', slug, props, shots, ln };
}
