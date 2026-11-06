import type { ConstructSpec } from './types';
import { FLAT } from './types';

export const LOGIC: readonly ConstructSpec[] = [
  {
    keyword: 'for',
    family: 'logic',
    syntax: 'for <var> in range(start, end[, step]) {\n  ...\n}',
    doc: 'Unrolls at compile time. The loop variable is a compile-time constant inside the block. Use `f"id{i}"` to give each object a unique id.',
    props: [],
    example:
      'for i in range(0, 8) {\n  rect f"bar{i}" = (i*0.5, 0) { w: 0.45, h: sin(i)*2+2, color: primary, opacity: 0.5 }\n}',
  },
  {
    keyword: 'if',
    family: 'logic',
    syntax: 'if <cond> {\n  ...\n} [elif <cond> {\n  ...\n}] [else {\n  ...\n}]',
    doc: 'Compile-time conditional. Useful for color-by-sign or emitting different objects based on loop variables.',
    props: [],
    example:
      'for i in range(-4, 5) {\n  if i >= 0 {\n    rect f"pos{i}" = (i, 0) { w: 0.8, h: i, color: primary }\n  } else {\n    rect f"neg{i}" = (i, i) { w: 0.8, h: 0-i, color: neutral }\n  }\n}',
  },
  {
    keyword: 'repeat',
    family: 'logic',
    syntax: 'repeat <var> in range(0, <count>) {\n  ...\n}',
    doc: "Expands at render time, not compile time — `<count>` can be a state expression (e.g. a slider), so the number of instances updates live as the learner drags it. The range must start at 0. Inside the body, `<var>` is a live runtime value (0..count-1), usable in any expression alongside real state. Each body object's id gets `#<i>` appended automatically, so plain ids are fine (no f-string needed). Capped at 500 instances.",
    props: [],
    example:
      'param n = 4 { range: [1, 40], step: 1 }\nrepeat i in range(0, n) {\n  rect r = (i*4/n, 0) { w: 4/n, h: (i*4/n)^2, color: accent, opacity: 0.3 }\n}\nslider n { label: "rectangles" }',
  },
  {
    keyword: 'reveal',
    family: 'logic',
    syntax: 'reveal {\n  ...objects...\n}',
    doc: "Objects inside stay hidden until the slide's exercise has been checked, then appear — the predict-then-reveal pattern (sketch/guess first, see the real answer after). Any normal object statement is allowed inside; a slide needs an exercise for the reveal to ever trigger.",
    props: [],
    example:
      'curve guess = 0 { color: neutral, style: dashed }\nreveal {\n  curve f = (x-1)^2 - 3 { color: primary, width: 3 }\n}',
  },
  {
    keyword: 'group',
    family: 'logic',
    spaces: [...FLAT.filter((t) => t !== 'circuit' && t !== 'magnet'), 'space3'],
    tier: 'composition',
    syntax:
      'group <id> {\n  ...objects...\n} [{ at: (x, y), rotate: <degrees>, scale: <k>, origin: (x, y), alpha: <expr>, show: <expr>, context }]\ngroup <id> = <def>(args) [{ ...same props }]',
    doc: "Moves, turns and scales a set of objects as one thing. Write the children in the group's own coordinates and the compiler rewrites each one's points, so `at`, `rotate` and `scale` can read a param and the whole set follows a slider. A child point p lands at `at + origin + scale * R(rotate) * (p - origin)`: `at` moves the group, `rotate` turns it (degrees counter-clockwise), `scale` grows it, and `origin` is the pivot the turn and the growth happen about, in the children's coordinates (default (0, 0)). In a space3 scene `at` and `origin` are (x, y, z) and `rotate` is (rx, ry, rz) in degrees, applied about x, then y, then z. Marker sizes, stroke widths and text sizes are pixels and never scale. `alpha`, `show` and `context` go to every child. The group's id works in a step's `indicate`, `focus` and `surround`, and in `morph`, where it crossfades and nothing moves. `group L = ladder(theta, 10) { at: (1, 0) }` is the same as a group holding that one `def` call, and the call's arguments may read params. Groups nest (the inner one applies first) and may hold a `repeat`, and a `repeat` may hold a group. Declare params, controls, steps and morphs outside it. A group that moves refuses what can't be rewritten exactly: a draggable point, an `area`, a `gas`, a curve with `where:`, a line given by `through:`, and a rotated `image`, `highlight` or `slope`.",
    props: [
      { name: 'at', type: 'point', ir: false, doc: 'where the group sits, (x, y) or (x, y, z)' },
      {
        name: 'rotate',
        type: 'expr',
        ir: false,
        shows: 'degrees | (rx, ry, rz)',
        doc: 'turn, counter-clockwise degrees (three angles in space3)',
      },
      { name: 'scale', type: 'expr', ir: false, doc: 'grow or shrink about origin' },
      {
        name: 'origin',
        type: 'point',
        ir: false,
        doc: "the pivot for rotate and scale, in the children's coordinates (default (0, 0))",
      },
      { name: 'alpha', type: 'expr', ir: false, doc: 'fades every child, multiplied into its own' },
      { name: 'show', type: 'expr', ir: false, doc: 'every child shows only while this holds' },
      { name: 'context', type: 'flag', ir: false, doc: 'every child becomes backdrop' },
    ],
    example:
      'param d = 2 { range: [0, 4], step: 0.5 }\nparam turn = 20 { range: [0, 90] }\ngroup flag { circle knob = (0, 0) { r: 0.4, color: accent } } { at: (d, 4) }\ngroup arm {\n  line bar = (0, 0) -> (3, 0) { color: primary, width: 4 }\n  point tip = (3, 0) { color: accent }\n} { at: (-4, -3), rotate: turn }\nslider d { label: "slide the flag" }\nslider turn { label: "turn the arm" }\nstep "The arm swings as one piece." { indicate: arm }',
  },
  {
    keyword: 'morph',
    family: 'logic',
    syntax: 'morph <from-id> -> <to-id> { by: <expr from 0 to 1> }',
    doc: "Turns one object into another without losing track of it. As `by` goes from 0 to 1 the first object fades out and the second fades in, and when both have a position they travel together from the first one's spot to the second's. Drive `by` with a param that a timeline step animates, and a word can visibly become its symbol right where it was. Any object can also take `alpha: <expr>` to fade as a whole, where `opacity:` is only a shape's fill, and any object can take `draw: <expr from 0 to 1>` to be drawn in progressively: a curve, line, vector or area left to right, a polygon or rect along its edge, a circle or arc sweeping round (a circle from angle 0, counter-clockwise, a rect from its top-left corner), and a point, label or image fading in. In a `space3` scene `segment3` and `polygon3` draw on the same way, and on a numberline a `point` fades in. Tie `draw` to a param a timeline step animates and the student builds the picture one press at a time, and can step back through it.",
    props: [{ name: 'by', type: 'expr', required: true }],
    example:
      'param m = 0 { range: [0, 1] }\nlabel word at (-4, 3) = "the gap"\nlabel sym at (2, 3) = "h"\nmorph word -> sym { by: m }\nstep "In words, it\'s the gap." { set: { m: 0 } }\nstep "Mathematicians call it h." { animate: { m: 1 }, dur: 900 }\nparam k = 0 { range: [0, 1] }\ncurve f = x^2 / 4 { draw: k }\nstep "Now draw the curve." { animate: { k: 1 }, dur: 1500 }',
  },
  {
    keyword: 'let',
    family: 'logic',
    syntax: 'let <name> = <expr>',
    doc: "Names a value. Can reference other `let` values and loop variables. A value that reads state (`let a = t * 2`) follows the scene, but can't set a `for` range, an `if` or an id.",
    props: [],
    example: 'let w = 0.4\nlet h = 2.5\nrect r = (0, 0) { w: w, h: h }',
  },
  {
    keyword: 'def',
    family: 'logic',
    syntax: 'def <name>(param1, param2, ...) {\n  ...\n}',
    doc: "Defines a reusable macro. Call it like a function: an argument is a number, or an expression that reads the scene's state and follows it live (a live one can't set a `for` range, an `if` or an id). Declared inside a `scene`, it's callable only in that scene. Declared at the top of a `lesson` (alongside its `slide`s), it's callable from every slide's scene in that lesson.",
    props: [],
    example:
      'def tick(x, len) {\n  line f"t{x}" = (x, 0) -> (x, len) { color: neutral }\n}\n\ntick(1, 0.2)\ntick(2, 0.2)\ntick(5, 0.4)',
  },
];
