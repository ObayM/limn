'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { SceneRoot, SceneView } from '@/engine/runtime/Scene';
import { LimnRoot } from '@/components/limn/root';
import { LiveText } from '@/engine/runtime/LiveText';
import { sceneViews, wholeScene } from '@/engine/ir/lesson';
import { exerciseVisible } from '@/engine/runtime/flow';
import { prefersReducedMotion } from '@/engine/runtime/frames';
import { NO_BEAT, beatsOf, bodyOf, revealOf } from '@/engine/runtime/beats';
import { emptyMemory, keptInitial, withMemory } from '@/engine/runtime/memory';
import { movesSceneSet } from '@/engine/checks/moves';
import { tracePath } from '@/engine/checks/hotspot';
import RichText, { proseClass } from './RichText';
import { TermsProvider } from './Terms';
import Callout from './Callout';
import Law from './Law';
import Worked from './Worked';
import GoalBanner from './GoalBanner';
import { cue } from './reveal';
import HintLadder from './HintLadder';
import StuckLadder from './StuckLadder';
import QuizExercise from './exercises/QuizExercise';
import NumericExercise from './exercises/NumericExercise';
import BuildExercise from './exercises/BuildExercise';
import HotspotExercise, { PathLayer } from './exercises/HotspotExercise';
import SketchExercise from './exercises/SketchExercise';
import MatchExercise from './exercises/MatchExercise';
import OrderExercise from './exercises/OrderExercise';
import SortExercise from './exercises/SortExercise';
import MarkExercise from './exercises/MarkExercise';
import PlaceExercise, { PlaceLayer, usePlace } from './exercises/PlaceExercise';
import TableExercise from './exercises/TableExercise';
import MovesExercise from './exercises/MovesExercise';
import EssayExercise from './exercises/EssayExercise';
import NameExercise from './exercises/NameExercise';
import ConfigurationExercise from './exercises/ConfigurationExercise';
import { useT } from '@/components/i18n/LocaleProvider';

const exerciseRegistry = {
  quiz: QuizExercise,
  numeric: NumericExercise,
  name: NameExercise,
  configuration: ConfigurationExercise,
  build: BuildExercise,
  hotspot: HotspotExercise,
  sketch: SketchExercise,
  match: MatchExercise,
  order: OrderExercise,
  sort: SortExercise,
  mark: MarkExercise,
  place: PlaceExercise,
  table: TableExercise,
  moves: MovesExercise,
  essay: EssayExercise,
};

const NO_MEMORY = emptyMemory();

const overlayOf = (ex, shown) =>
  shown && ex.overlay && ex.follows !== undefined
    ? { follows: ex.follows, over: ex.over, tol: ex.tol }
    : undefined;

const initialValues = (ir) =>
  Object.fromEntries(Object.entries(ir.state ?? {}).map(([k, sv]) => [k, sv.init]));

export default function SlideView({
  slide: source,
  value,
  checked,
  correct,
  onChange,
  goalsMet,
  onScopeChange,
  revealAnswer = true,
  onStepChange = () => {},
  memory = NO_MEMORY,
  onHint = () => {},
  onShowMe = () => {},
  onStuck = () => {},
  onAskTutor = undefined,
  beat = NO_BEAT,
  split = false,
}) {
  const t = useT();
  const slide = withMemory(source, memory);
  const [command, setCommand] = useState(null);
  const commands = useRef(Date.now());
  const root = useRef(null);
  const [step, setStep] = useState({ slideId: slide.id, idx: 0 });
  const stepIdx = step.slideId === slide.id ? step.idx : 0;
  const handleStep = (idx) => {
    setStep({ slideId: slide.id, idx });
    onStepChange(idx);
  };
  const staged = beat !== undefined;
  const beats = useMemo(() => (staged ? beatsOf(source) : null), [source, staged]);
  const reveal = beats ? revealOf(beats, beat) : undefined;
  const count = (i) => reveal && (reveal.blocks[i] ?? 0);
  const shown = staged || checked || exerciseVisible(slide, goalsMet, stepIdx);
  const showMe = (i) => {
    const showme = i === 'exercise' ? slide.exercise?.showme : slide.goals?.[i]?.showme;
    if (!showme) return;
    if (i === 'exercise')
      root.current?.querySelector('figure')?.scrollIntoView?.({
        block: 'center',
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      });
    setCommand({ id: ++commands.current, slideId: slide.id, ...showme });
    onShowMe(i);
  };
  const Exercise = slide.exercise && shown ? exerciseRegistry[slide.exercise.kind] : null;

  const isHotspot = slide.exercise?.kind === 'hotspot';
  const path = isHotspot ? slide.exercise.path : undefined;
  const trace = path && tracePath(path, value);
  const taps = path && Array.isArray(value) ? value : [];
  const onTap =
    isHotspot && !checked && !trace?.done
      ? (x, y) => onChange(path ? [...taps, [x, y]] : [x, y])
      : undefined;
  const lastTap = taps.at(-1);
  const marker = path
    ? trace.lastMissed
      ? { x: lastTap[0], y: lastTap[1], correct: false }
      : undefined
    : isHotspot && Array.isArray(value)
      ? { x: value[0], y: value[1], correct: checked ? correct : undefined }
      : undefined;

  const place = usePlace(slide, value, checked, onChange);
  const placeLayer =
    place && Exercise
      ? (cx) => <PlaceLayer place={place} cx={cx} revealed={checked && revealAnswer} />
      : trace?.reached
        ? (cx) => <PathLayer path={path} reached={trace.reached} cx={cx} />
        : undefined;

  const isSketch = slide.exercise?.kind === 'sketch';
  const inputLayer = isSketch
    ? {
        mode: slide.exercise.mode,
        value,
        onChange,
        disabled: checked,
        maxPoints: slide.exercise.mode === 'points' ? slide.exercise.targets.length : undefined,
        overlay: overlayOf(slide.exercise, checked && revealAnswer),
      }
    : undefined;

  const body = bodyOf(slide);
  const revealed = checked && revealAnswer;
  const { scene, pane, scenes } = source;
  const whole = useMemo(() => wholeScene({ scene, pane, scenes }), [scene, pane, scenes]);
  const consequence =
    slide.exercise?.kind === 'moves' && whole
      ? JSON.stringify(movesSceneSet(slide.exercise, value, initialValues(whole)))
      : 'null';
  useEffect(() => {
    const set = JSON.parse(consequence);
    if (set) setCommand({ id: ++commands.current, slideId: slide.id, set, duration: 0 });
  }, [consequence, slide.id]);
  const views = useMemo(() => sceneViews({ scene, pane, scenes }), [scene, pane, scenes]);

  const blocks = body.map((block, i) =>
    block.kind === 'prose' ? (
      <RichText key={i} blocks className={proseClass} reveal={count(i)}>
        {block.text}
      </RichText>
    ) : block.kind === 'callout' ? (
      <Callout key={i} block={block} reveal={count(i)} />
    ) : block.kind === 'law' ? (
      <Law key={i} law={block} reveal={count(i)} />
    ) : block.kind === 'worked' ? (
      <Worked key={i} worked={block} reveal={count(i)} />
    ) : !scene ? null : block.index === undefined ? (
      <div key="scene" dir="ltr" className={cue(count(i))}>
        <SceneView
          ir={scene}
          pane={pane}
          onTap={onTap}
          marker={marker}
          revealed={revealed}
          inputLayer={inputLayer}
          layer={placeLayer}
          tapLabel={t('exercise.sceneAria')}
          onStepChange={handleStep}
          step={reveal && Math.max(0, count(i) - 1)}
        />
      </div>
    ) : views[block.index + 1] ? (
      <div key={`scene-${block.index}`} dir="ltr" className={cue(count(i))}>
        <SceneView {...views[block.index + 1]} revealed={revealed} />
      </div>
    ) : null
  );

  const tail = (
    <>
      {slide.goals && (
        <GoalBanner
          key={slide.id}
          goals={slide.goals}
          goalsMet={goalsMet}
          onShowMe={showMe}
          reveal={reveal?.goals}
        />
      )}

      {Exercise && (
        <div
          className={
            cue(reveal?.exercise) ??
            (slide.exercise?.after !== undefined ? 'animate-fade-in-up' : undefined)
          }
          data-feedback={checked ? (correct ? 'correct' : 'wrong') : undefined}
        >
          <Exercise
            slide={slide}
            value={value}
            checked={checked}
            correct={correct}
            onChange={onChange}
            revealAnswer={revealAnswer}
            place={place}
          />
          <div className="mt-4 flex flex-col items-start gap-2">
            <HintLadder
              key={slide.id}
              hints={slide.exercise.hints}
              disabled={checked}
              onReveal={onHint}
              onShowMe={slide.exercise.showme && (() => showMe('exercise'))}
            />
            <StuckLadder
              key={`stuck-${slide.id}`}
              ladder={slide.exercise.stuck}
              disabled={checked}
              onStep={onStuck}
              onAskTutor={onAskTutor}
            />
          </div>
        </div>
      )}
    </>
  );

  const text =
    split && whole ? (
      <LimnRoot ref={root} className="grid grid-cols-2 items-start gap-x-10" data-role-scope>
        <div className="flex min-w-0 flex-col gap-[26px]" data-column="text">
          {blocks.filter((_, i) => body[i].kind !== 'scene')}
          {tail}
        </div>
        <div className="sticky top-0 flex min-w-0 flex-col gap-[26px]" data-column="scenes">
          {blocks.filter((_, i) => body[i].kind === 'scene')}
        </div>
      </LimnRoot>
    ) : (
      <LimnRoot ref={root} className="flex flex-col gap-[26px]" data-role-scope>
        {blocks}
        {tail}
      </LimnRoot>
    );

  const content = source.terms ? <TermsProvider terms={source.terms}>{text}</TermsProvider> : text;

  if (!whole) return content;
  return (
    <SceneRoot
      ir={whole}
      onScopeChange={onScopeChange}
      command={command?.slideId === slide.id ? command : undefined}
      initial={keptInitial(slide, memory)}
    >
      <LiveText exprs={source.live}>{content}</LiveText>
    </SceneRoot>
  );
}
