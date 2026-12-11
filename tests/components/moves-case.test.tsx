import React, { useState } from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { compileLesson } from '@/engine/lang';
import { lessonSchema } from '@/engine/ir/lesson';
import { LocaleProvider } from '@/components/i18n/LocaleProvider';
import SlideView from '@/components/lesson/SlideView';

const CASE = lessonSchema.parse(
  compileLesson(`lesson "L" {
  slide "s" {
    id: "s"
    scene plane {
      x: [0, 10]
      y: [0, 2]
      axes: false
      bool faint = false
      label at (6, 1) = "She feels faint" { show: faint }
    }
    moves {
      ask "What do you do?"
      from "Fundus soft."
      move "The fundus firms." {
        * "Massage the fundus"
        - "Walk her to the bathroom" { why: "She is losing blood.", then: "She feels faint as she stands.", set: { faint: true } }
        - "Recheck later" { why: "Waiting lets it go on." }
      }
    }
  }
}`)
).slides[0];

function Harness() {
  const [value, setValue] = useState<unknown>([[]]);
  return (
    <LocaleProvider lang="en">
      <SlideView
        slide={CASE}
        value={value}
        checked={false}
        correct={null}
        onChange={setValue}
        goalsMet={[]}
        onScopeChange={() => {}}
      />
    </LocaleProvider>
  );
}

describe('a moves case on the page', () => {
  it('shows what happens and changes the scene after a wrong pick, then rolls it back', async () => {
    render(<Harness />);
    expect(screen.queryByText('She feels faint')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Walk her to the bathroom' }));
    expect(screen.getByText('She feels faint as she stands.')).toBeTruthy();
    expect(await screen.findByText('She feels faint')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Recheck later' }));
    expect(screen.queryByText('She feels faint as she stands.')).toBeNull();
    expect(screen.queryByText('She feels faint')).toBeNull();
  });
});
