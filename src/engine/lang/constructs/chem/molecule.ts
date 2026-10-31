import type { Stmt } from '../../ast';
import { CompileError } from '../../errors';
import { cNum, evalFstr, evalId, known } from '../../emit/helpers';
import type { CompileScope } from '../../emit/helpers';
import type { EmitCtx } from '../../emit/ctx';
import type { ParserCtx } from '../../parse/ctx';
import { drawMolecule, SmilesError } from '@/engine/chem/draw';
import { molarMass, molecularFormula } from '@/engine/chem/formula';
import { LayoutError } from '@/engine/chem/layout2d';
import type { View } from '@/engine/chem/layout2d';
import { atPosition3, emitMolecule3 } from './molecule3';

const VIEWS: readonly View[] = ['full', 'condensed', 'skeletal'];
const BOND_WIDTH = 1.6;
const INK = 'var(--color-neutral-800)';

export function emitMolecule(
  s: Extract<Stmt, { k: 'molecule' }>,
  cScope: CompileScope,
  ctx: EmitCtx
): void {
  known('molecule', s.props, s.ln);
  ctx.fits('molecule', s.props, s.ln);
  const id = evalId(s.id, cScope, s.ln);
  if (ctx.groups.has(id))
    throw new CompileError(`"${id}" is already used by another object or group`, s.ln);
  const space3 = ctx.ir.space.type === 'space3';
  if (!space3 && ctx.ir.space.aspect !== 'equal')
    throw new CompileError(
      'a molecule needs aspect: equal on its scene, or its bond angles come out skewed',
      s.ln
    );

  if (s.smiles.k !== 'str')
    throw new CompileError('molecule takes its SMILES as a quoted string', s.ln);
  const smiles = s.smiles.fstr ? evalFstr(s.smiles.v, cScope) : s.smiles.v;

  const viewV = s.props.get('view');
  let view: View = 'full';
  if (viewV !== undefined && viewV !== true) {
    if (viewV.k === 'id' && viewV.name === 'ball') {
      if (!space3)
        throw new CompileError(
          'view: ball is the 3D drawing, it needs a scene space3. In a plane scene use full, condensed or skeletal',
          s.ln
        );
    } else if (viewV.k !== 'id' || !VIEWS.includes(viewV.name as View))
      throw new CompileError('molecule view: takes ball | full | condensed | skeletal', s.ln);
    else if (space3)
      throw new CompileError(
        `view: ${viewV.name} is a flat drawing, it needs a plane scene. In a scene space3 a molecule is view: ball`,
        s.ln
      );
    else view = viewV.name as View;
  }

  if (space3) {
    const at3 = atPosition3(s.props.get('at'), cScope, s.ln);
    const sizeV3 = s.props.get('size');
    const size3 = sizeV3 !== undefined && sizeV3 !== true ? cNum(sizeV3, cScope, s.ln) : 1;
    if (!(size3 > 0)) throw new CompileError('molecule size: must be above zero', s.ln);
    const common3: any = {};
    ctx.applyCommon(common3, s.props, cScope, s.ln);
    emitMolecule3(s, smiles, at3, size3, s.props.has('labels'), common3, cScope, ctx);
    return;
  }

  const atV = s.props.get('at');
  let ax = 0;
  let ay = 0;
  if (atV !== undefined && atV !== true) {
    if (atV.k !== 'tuple' || atV.items.length !== 2)
      throw new CompileError('molecule at: takes (x, y)', s.ln);
    ax = cNum(atV.items[0], cScope, s.ln);
    ay = cNum(atV.items[1], cScope, s.ln);
  }
  const sizeV = s.props.get('size');
  const size = sizeV !== undefined && sizeV !== true ? cNum(sizeV, cScope, s.ln) : 1;
  if (!(size > 0)) throw new CompileError('molecule size: must be above zero', s.ln);

  let drawing;
  try {
    drawing = drawMolecule(smiles, view);
  } catch (e) {
    if (e instanceof SmilesError)
      throw new CompileError(
        `molecule "${smiles}": ${e.message} (SMILES column ${e.column + 1})`,
        s.ln,
        s.smilesCol - 1 + e.column
      );
    if (e instanceof LayoutError)
      throw new CompileError(`molecule "${smiles}": ${e.message}`, s.ln, s.smilesCol - 1);
    throw e;
  }

  const common: any = {};
  ctx.applyCommon(common, s.props, cScope, s.ln);
  common.color ??= INK;
  const place = (v: number, origin: number) => Math.round((origin + v * size) * 1e6) / 1e6;
  const named = (key: string) =>
    Object.keys(drawing.groups)
      .filter((g) => drawing.groups[g].includes(key))
      .map((g) => `${id}_${g}`);
  const base = (part: string, key: string, groups: string[]) => ({
    ...common,
    group: [id, ...groups, ...named(key)],
    id: `${id}_${part}`,
  });

  ctx.groups.set(id, s.ln);
  const out: any[] = [];
  for (const b of drawing.bonds)
    for (const l of b.lines)
      out.push({
        ...base(l.id, b.id, [`${id}_${b.id}`]),
        type: 'line',
        x1: place(l.x1, ax),
        y1: place(l.y1, ay),
        x2: place(l.x2, ax),
        y2: place(l.y2, ay),
        strokeWidth: common.strokeWidth ?? BOND_WIDTH,
      });
  for (const r of drawing.rings)
    out.push({
      ...base(r.id, r.id, []),
      type: 'circle',
      x: place(r.x, ax),
      y: place(r.y, ay),
      r: Math.round(r.r * size * 1e6) / 1e6,
      opacity: 0,
      strokeWidth: common.strokeWidth ?? BOND_WIDTH,
    });
  for (const a of [...drawing.atoms, ...drawing.hydrogens])
    out.push({
      ...base(a.id, a.id, []),
      type: 'atom',
      x: place(a.x, ax),
      y: place(a.y, ay),
      text: a.text,
      unit: size,
    });

  for (const b of drawing.bonds) ctx.groups.set(`${id}_${b.id}`, s.ln);
  for (const g of Object.keys(drawing.groups)) ctx.groups.set(`${id}_${g}`, s.ln);
  ctx.molecules.set(id, drawing.molecule);
  ctx.ir.objects.push(...out);
}

export function parseMolecule(p: ParserCtx, ln: number): Stmt {
  p.eat('IDENT', 'molecule');
  const id = p.parseId();
  p.eat('ASSIGN');
  const smilesCol = p.tokens[p.pos].col;
  const smiles = p.parseExpr();
  const props = p.parsePropsBlock();
  p.endStmt();
  return { k: 'molecule', id, smiles, smilesCol, props, ln };
}

const SUBSCRIPT = '\u2080\u2081\u2082\u2083\u2084\u2085\u2086\u2087\u2088\u2089';

export function fillMolecules(raw: string, tex: boolean, ctx: EmitCtx, ln: number): string {
  return raw.replace(/\{(formula|mass)\((\w+)\)\}/g, (_, fn: string, id: string) => {
    const mol = ctx.molecules.get(id);
    if (!mol) throw new CompileError(`${fn}(${id}): no molecule "${id}" declared above this`, ln);
    if (fn === 'formula') {
      const f = molecularFormula(mol);
      return tex
        ? f.replace(/(\d+)(?=[A-Z+-]|$)/g, '_{$1}')
        : f.replace(/\d/g, (d) => SUBSCRIPT[+d]);
    }
    const m = molarMass(mol);
    if (m === null)
      throw new CompileError(`mass(${id}): an element in "${id}" has no atomic mass here`, ln);
    return String(m);
  });
}
