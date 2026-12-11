import type { ConstructSpec } from './types';

const RH = `scene flow {
  bool given = false
  box mum = "Rh− mother, Rh+ baby"
  box mix = "Baby's red cells reach her blood at birth"
  box anti = "She makes anti-D antibodies" { color: primary }
  box cross = "Next Rh+ baby: antibodies cross the placenta"
  box lysis = "The baby's red cells break down"
  box anemia = "Anaemia, heart failure, hydrops"
  box bili = "Bilirubin rises: jaundice"
  mum -> mix
  mix -> anti { cut: given, label: "anti-D within 72 h" }
  anti -> cross -> lysis -> anemia
  lysis -> bili
  toggle given { label: "Give anti-D within 72 hours of birth" }
}`;

export const FLOW: readonly ConstructSpec[] = [
  {
    keyword: 'box',
    family: 'diagram',
    syntax: 'box <id> = "short phrase" { [color], [show], [alpha], [needs: all] }  OR  box <id> = ?',
    doc: 'One step of a `scene flow`: a short phrase (at most 50 characters) or one `$...$` formula, never both. Every box in a flow is drawn the same size, set by the longest text wrapped to three lines, so keep them alike in length. `box <id> = ?` is an empty box for the learner to fill. The box id names it for `step` (`add`, `focus`, `indicate`, `surround`) and for `hotspot { target part <id> }`. Give the one box that matters `color: primary` and leave the rest plain.',
    props: [
      { name: 'color', type: 'color', doc: 'its edge; `primary` for the box that matters' },
      { name: 'show', type: 'expr', doc: 'draw it only while this is true; its arrows follow' },
      { name: 'alpha', type: 'expr', doc: 'opacity from 0 to 1' },
      {
        name: 'needs',
        type: 'id',
        shows: 'all',
        doc: 'with `cut:`, stay lit only while every arrow in is live, for causes that must all be present',
      },
    ],
    example: RH,
  },
  {
    keyword: 'arrow',
    family: 'diagram',
    syntax: '<id> -> <id> [-> <id> ...] { [label: "..."], [cut: <condition>], [color], [style], [show] }',
    doc: 'Joins boxes by their ids; `a -> b -> c` draws two arrows, and `-->` works the same. Each arrow is named after its ends, `a_b`, for `step` and `hotspot`. `cut:` breaks the arrow while the condition holds: it turns dashed and faint, and every box that can no longer be reached from a box with no arrows in fades. A box stays lit while any live arrow still reaches it, unless it has `needs: all`.',
    props: [
      { name: 'label', type: 'str', doc: 'a few words beside the arrow' },
      { name: 'cut', type: 'expr', shows: 'condition', doc: 'break the arrow while this holds' },
      { name: 'color', type: 'color' },
      { name: 'style', type: { enum: ['solid', 'dashed', 'dotted'] } },
      { name: 'show', type: 'expr', doc: 'draw it only while this is true' },
    ],
    example: RH,
  },
];

const MILK = `scene timeline {
  x: [0, 14]
  xlabel: "days after birth"
  span colostrum = [0, 3] { label: "Colostrum" }
  span transitional = [3, 10] { label: "Transitional milk" }
  span mature = [10, 14] { label: "Mature milk" }
  event engorge = 3.5 { label: "Engorgement, day 3 to 4" }
  marker day = 1
}`;

export const TIMELINE_SPEC: readonly ConstructSpec[] = [
  {
    keyword: 'span',
    family: 'diagram',
    syntax: 'span <id> = [from, to] { [label: "..."], [color], [show] }',
    doc: 'A stretch of time on a `scene timeline`, drawn as a bar. Spans that overlap go into lanes of their own. A label that fits sits inside the bar, a longer one above it. A span with no label is an empty bar, for the learner to name. Its id names it for `step` and `hotspot { target part <id> }`.',
    props: [
      { name: 'label', type: 'str', doc: 'what the stretch is' },
      { name: 'color', type: 'color', doc: 'its edge' },
      { name: 'show', type: 'expr', doc: 'draw it only while this is true' },
    ],
    example: MILK,
  },
  {
    keyword: 'event',
    family: 'diagram',
    syntax: 'event <id> = <at> { label: "...", [color], [show] }',
    doc: 'A moment on a `scene timeline`: a tick up from the axis with its label. Labels that would collide are staggered into rows.',
    props: [
      { name: 'label', type: 'str', doc: 'what happened (required)' },
      { name: 'color', type: 'color' },
      { name: 'show', type: 'expr', doc: 'draw it only while this is true' },
    ],
    example: MILK,
  },
  {
    keyword: 'marker',
    family: 'diagram',
    syntax: 'marker <id> = <start> { [step: <n>], [color] }',
    doc: 'A line across the timeline the learner drags along the axis. It declares the param `<id>` itself, ranging over `x:`, so goals and labels can read it (no `param` line). The span under it lights up and the rest go faint. It snaps to whole numbers on an axis of 5 or more, to tenths below that, or to `step:`. One per timeline.',
    props: [
      { name: 'step', type: 'num', doc: 'what it snaps to' },
      { name: 'color', type: 'color', doc: 'the line and its handle; primary by default' },
    ],
    example: MILK,
  },
];
