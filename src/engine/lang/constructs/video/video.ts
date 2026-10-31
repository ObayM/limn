import type { Stmt } from '../../ast';
import type { SceneIR } from '@/engine/ir/types';
import { videoSchema, VIDEO_IR_VERSION } from '@/engine/ir/video';
import type { VideoIR } from '@/engine/ir/video';
import { CompileError } from '../../errors';
import { suggest, pStr, pIdOrStr, slug } from '../../emit/helpers';
import { emit } from '../../emit/scene';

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
