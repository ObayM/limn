import { describe, it, expect } from 'vitest';
import { compileVideo, compileLesson } from '@/engine/lang';
import { videoSchema } from '@/engine/ir/video';

describe('compileVideo', () => {
  it('compiles the full example to the expected IR', () => {
    const source = `video "phy-current" {
  title: "What current is"
  lang: ar
  subject: physics
  lesson: "phy-l1-current"

  shot "The wire" {
    id: "wire"
    scene plane {
      x: [0, 32]
      y: [-9, 9]
      axes: false
      bool seen = false
      param t = 0 { range: [0, 10] }
      point p = (t, 0)
    }

    screen "A wire on its own" {
      say: "a note for the speaker"
      set { seen: true }
      > [free electrons]{charge}
      >> What are they doing? | Guess.
      animate { t: 3 } { dur: 2000, ease: easeInOut }
      pause 5
    }
  }

  shot "Zoomed wire" {
    enter: zoom (6, 4)
    screen "Second view" {
      > Electron drift
    }
  }
}`;

    const ir = compileVideo(source);
    expect(videoSchema.parse(ir)).toEqual(ir);
    expect(ir).toMatchObject({
      version: 1,
      slug: 'phy-current',
      title: 'What current is',
      lang: 'ar',
      subject: 'physics',
      lesson: 'phy-l1-current',
    });

    expect(ir.shots).toHaveLength(2);

    const shot1 = ir.shots[0];
    expect(shot1.id).toBe('wire');
    expect(shot1.title).toBe('The wire');
    expect(shot1.enter).toBeUndefined();
    expect(shot1.scene).toBeDefined();
    expect(shot1.scene?.space.type).toBe('plane');
    expect(shot1.screens).toHaveLength(1);

    const screen1 = shot1.screens[0];
    expect(screen1.title).toBe('A wire on its own');
    expect(screen1.say).toBe('a note for the speaker');
    expect(screen1.items).toEqual([
      { kind: 'set', values: { seen: true } },
      { kind: 'line', size: 'text', parts: ['[free electrons]{charge}'] },
      { kind: 'line', size: 'big', parts: ['What are they doing?', 'Guess.'] },
      { kind: 'animate', to: { t: 3 }, dur: 2000, ease: 'easeInOut' },
      { kind: 'pause', seconds: 5 },
    ]);

    const shot2 = ir.shots[1];
    expect(shot2.id).toBe('shot-2');
    expect(shot2.title).toBe('Zoomed wire');
    expect(shot2.enter).toEqual({ kind: 'zoom', x: 6, y: 4 });
    expect(shot2.screens).toHaveLength(1);
    expect(shot2.screens[0].items).toEqual([
      { kind: 'line', size: 'text', parts: ['Electron drift'] },
    ]);
  });

  it('splits lines on pipe space but never inside math', () => {
    const source = `video "math-split" {
  title: "Math split"
  lang: en
  subject: math

  shot "Shot 1" {
    screen "Screen 1" {
      > First | Second | Third
      >> $a | b$ | Guess
      > Multi $x | y$ math | $z | w$ formula
    }
  }
}`;

    const ir = compileVideo(source);
    const items = ir.shots[0].screens[0].items;
    expect(items[0]).toEqual({
      kind: 'line',
      size: 'text',
      parts: ['First', 'Second', 'Third'],
    });
    expect(items[1]).toEqual({
      kind: 'line',
      size: 'big',
      parts: ['$a | b$', 'Guess'],
    });
    expect(items[2]).toEqual({
      kind: 'line',
      size: 'text',
      parts: ['Multi $x | y$ math', '$z | w$ formula'],
    });
  });

  it('handles >> vs > line types', () => {
    const source = `video "lines" {
  title: "Lines"
  lang: en
  subject: physics

  shot "S" {
    screen "Sc" {
      > small line
      >> big line
    }
  }
}`;

    const ir = compileVideo(source);
    const items = ir.shots[0].screens[0].items;
    expect(items[0]).toEqual({ kind: 'line', size: 'text', parts: ['small line'] });
    expect(items[1]).toEqual({ kind: 'line', size: 'big', parts: ['big line'] });
  });

  it('applies defaults for shot id, animate dur, and ease', () => {
    const source = `video "defaults" {
  title: "Defaults"
  lang: en
  subject: math

  shot "First shot" {
    scene plane {
      x: [-5, 5]
      y: [-5, 5]
      param a = 0
    }
    screen "Sc" {
      animate { a: 10 }
    }
  }

  shot "Second shot" {
    screen "Sc2" {
      > Hello
    }
  }
}`;

    const ir = compileVideo(source);
    expect(ir.shots[0].id).toBe('shot-1');
    expect(ir.shots[1].id).toBe('shot-2');
    const animateItem = ir.shots[0].screens[0].items[0];
    expect(animateItem).toEqual({
      kind: 'animate',
      to: { a: 10 },
      dur: 1000,
      ease: 'easeInOut',
    });
  });

  it('rejects set or animate without a scene', () => {
    const setNoScene = `video "v" {
  title: "V"
  lang: en
  subject: math

  shot "S" {
    screen "Sc" {
      set { a: 1 }
    }
  }
}`;
    expect(() => compileVideo(setNoScene)).toThrow(/set needs a scene in this shot/);

    const animateNoScene = `video "v" {
  title: "V"
  lang: en
  subject: math

  shot "S" {
    screen "Sc" {
      animate { a: 1 }
    }
  }
}`;
    expect(() => compileVideo(animateNoScene)).toThrow(/animate needs a scene in this shot/);
  });

  it('rejects undeclared key with did-you-mean suggestion', () => {
    const source = `video "v" {
  title: "V"
  lang: en
  subject: math

  shot "S" {
    scene plane {
      x: [-5, 5]
      y: [-5, 5]
      param radius = 1
    }
    screen "Sc" {
      set { raduis: 2 }
    }
  }
}`;
    expect(() => compileVideo(source)).toThrow(
      /"raduis" is not declared in this shot's scene — did you mean "radius"\?/
    );
  });

  it('rejects type mismatch against scene state', () => {
    const numMismatch = `video "v" {
  title: "V"
  lang: en
  subject: math

  shot "S" {
    scene plane {
      x: [-5, 5]
      y: [-5, 5]
      param t = 0
    }
    screen "Sc" {
      set { t: "invalid" }
    }
  }
}`;
    expect(() => compileVideo(numMismatch)).toThrow(/"t" needs a number/);

    const boolMismatch = `video "v" {
  title: "V"
  lang: en
  subject: math

  shot "S" {
    scene plane {
      x: [-5, 5]
      y: [-5, 5]
      bool flag = false
    }
    screen "Sc" {
      set { flag: 123 }
    }
  }
}`;
    expect(() => compileVideo(boolMismatch)).toThrow(/"flag" needs true or false/);

    const enumMismatch = `video "v" {
  title: "V"
  lang: en
  subject: math

  shot "S" {
    scene plane {
      x: [-5, 5]
      y: [-5, 5]
      choice mode = "fast" { options: ["fast", "slow"] }
    }
    screen "Sc" {
      set { mode: "medium" }
    }
  }
}`;
    expect(() => compileVideo(enumMismatch)).toThrow(/"mode" must be one of/);
  });

  it('rejects animate on non-number state', () => {
    const source = `video "v" {
  title: "V"
  lang: en
  subject: math

  shot "S" {
    scene plane {
      x: [-5, 5]
      y: [-5, 5]
      bool seen = false
    }
    screen "Sc" {
      animate { seen: 1 }
    }
  }
}`;
    expect(() => compileVideo(source)).toThrow(/"seen" is not a number and cannot be animated/);
  });

  it('rejects enter: zoom on the first shot', () => {
    const source = `video "v" {
  title: "V"
  lang: en
  subject: math

  shot "First" {
    enter: zoom (1, 2)
    screen "Sc" {
      > hello
    }
  }
}`;
    expect(() => compileVideo(source)).toThrow(/the first shot has nothing to zoom from/);
  });

  it('rejects duplicate shot ids', () => {
    const source = `video "v" {
  title: "V"
  lang: en
  subject: math

  shot "S1" {
    id: "wire"
    screen "Sc1" {
      > A
    }
  }
  shot "S2" {
    id: "wire"
    screen "Sc2" {
      > B
    }
  }
}`;
    expect(() => compileVideo(source)).toThrow(/two shots with the same id "wire"/);
  });

  it('rejects a second scene in a shot', () => {
    const source = `video "v" {
  title: "V"
  lang: en
  subject: math

  shot "S" {
    scene plane {
      x: [-1, 1]
      y: [-1, 1]
    }
    scene plane {
      x: [-1, 1]
      y: [-1, 1]
    }
    screen "Sc" {
      > A
    }
  }
}`;
    expect(() => compileVideo(source)).toThrow(/a shot can have at most one scene/);
  });

  it('rejects a second say in a screen', () => {
    const source = `video "v" {
  title: "V"
  lang: en
  subject: math

  shot "S" {
    screen "Sc" {
      say: "first"
      say: "second"
      > text
    }
  }
}`;
    expect(() => compileVideo(source)).toThrow(/a screen can have at most one say/);
  });

  it('rejects a shot with no screens', () => {
    const source = `video "v" {
  title: "V"
  lang: en
  subject: math

  shot "S" {}
}`;
    expect(() => compileVideo(source)).toThrow(/shot needs at least one screen/);
  });

  it('rejects a video with no shots', () => {
    const source = `video "v" {
  title: "V"
  lang: en
  subject: math
}`;
    expect(() => compileVideo(source)).toThrow(/video needs at least one shot/);
  });

  it('rejects empty parts or empty lines in prose', () => {
    const emptyPart = `video "v" {
  title: "V"
  lang: en
  subject: math
  shot "S" {
    screen "Sc" {
      > First |  | Third
    }
  }
}`;
    expect(() => compileVideo(emptyPart)).toThrow(/line cannot have an empty part/);

    const emptyLine = `video "v" {
  title: "V"
  lang: en
  subject: math
  shot "S" {
    screen "Sc" {
      >
    }
  }
}`;
    expect(() => compileVideo(emptyLine)).toThrow(/line cannot be empty/);
  });

  it('rejects pause with non-positive duration', () => {
    const source = `video "v" {
  title: "V"
  lang: en
  subject: math
  shot "S" {
    screen "Sc" {
      pause 0
    }
  }
}`;
    expect(() => compileVideo(source)).toThrow(/pause seconds must be greater than 0/);
  });

  it('still compiles existing lessons with > prose', () => {
    const source = `lesson "L" {
  slide "S" {
    id: "s"
    > This is standard lesson prose with > inside text.
  }
}`;
    const ir = compileLesson(source);
    expect(ir.slides[0].body?.[0]).toEqual({
      kind: 'prose',
      text: 'This is standard lesson prose with > inside text.',
    });
  });

  it('accepts string literals for lang and subject and supports negative numbers', () => {
    const source = `video "v-quoted" {
  title: "Quoted"
  lang: "en"
  subject: "math"

  shot "S1" {
    scene plane {
      x: [-10, 10]
      y: [-10, 10]
      param val = 0
    }
    screen "Sc1" {
      set { val: -5 }
    }
  }

  shot "S2" {
    enter: zoom (-2, 4.5)
    screen "Sc2" {
      > Done
    }
  }
}`;
    const ir = compileVideo(source);
    expect(ir.lang).toBe('en');
    expect(ir.subject).toBe('math');
    expect(ir.shots[0].screens[0].items[0]).toEqual({
      kind: 'set',
      values: { val: -5 },
    });
    expect(ir.shots[1].enter).toEqual({
      kind: 'zoom',
      x: -2,
      y: 4.5,
    });
  });

  it('rejects unknown properties in video, shot, or animate', () => {
    const badVideoProp = `video "v" {
  title: "V"
  lang: en
  subject: math
  unknown: 1
  shot "S" { screen "Sc" { > Hi } }
}`;
    expect(() => compileVideo(badVideoProp)).toThrow(/unknown video property "unknown"/);

    const badShotProp = `video "v" {
  title: "V"
  lang: en
  subject: math
  shot "S" {
    extra: true
    screen "Sc" { > Hi }
  }
}`;
    expect(() => compileVideo(badShotProp)).toThrow(/unknown shot property "extra"/);

    const badAnimateProp = `video "v" {
  title: "V"
  lang: en
  subject: math
  shot "S" {
    scene plane {
      x: [-1, 1]
      y: [-1, 1]
      param t = 0
    }
    screen "Sc" {
      animate { t: 1 } { speed: 10 }
    }
  }
}`;
    expect(() => compileVideo(badAnimateProp)).toThrow(/unknown animate property "speed"/);
  });
});
