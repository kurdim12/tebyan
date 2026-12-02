import React from 'react';
import { Composition } from 'remotion';
import { Film } from './Film';
import ar from './timeline-ar.json';
import en from './timeline-en.json';
import type { Timeline } from './types';
import { Intro, type IntroTimeline } from './Intro';
import introAr from './intro-ar.json';
import introEn from './intro-en.json';
import { Canvas, type CanvasTimeline } from './Canvas';
import canvasAr from './canvas-ar.json';
import canvasEn from './canvas-en.json';
import { Round, type RoundTimeline } from './Round';
import roundAr from './round-ar.json';
import roundEn from './round-en.json';
import { Explain, type ExplainTimeline } from './Explain';
import explainAr from './explain-ar.json';
import explainEn from './explain-en.json';

// Four films (night build §9.3): Arabic and English, each with narration and without (for a live voice-over).
export const RemotionRoot: React.FC = () => (
  <>
    {([['ar', ar], ['en', en]] as const).map(([lang, tl]) =>
      [true, false].map((vo) => (
        <Composition
          key={lang + vo}
          id={'Film-' + lang + (vo ? '' : '-novo')}
          component={Film}
          durationInFrames={(tl as unknown as Timeline).total}
          fps={30}
          width={1920}
          height={1080}
          defaultProps={{ tl: tl as unknown as Timeline, vo }}
        />
      ))
    )}
    {/* the 30 s pitch intro (film/scripts/intro.py): plays before the pitch, no data */}
    {([['ar', introAr], ['en', introEn]] as const).map(([lang, tl]) => (
      <Composition
        key={'intro-' + lang}
        id={'Intro-' + lang}
        component={Intro}
        durationInFrames={(tl as unknown as IntroTimeline).total}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={{ tl: tl as unknown as IntroTimeline }}
      />
    ))}
    {([['ar', canvasAr], ['en', canvasEn]] as const).map(([lang, tl]) => (
      <Composition
        key={'canvas-' + lang}
        id={'Canvas-' + lang}
        component={Canvas}
        durationInFrames={(tl as unknown as CanvasTimeline).total}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={{ tl: tl as unknown as CanvasTimeline }}
      />
    ))}
    {/* «الجولة»: the business model canvas as a ward round, a film on its own (film/scripts/round.py) */}
    {([['ar', roundAr], ['en', roundEn]] as const).map(([lang, tl]) => (
      <Composition
        key={'round-' + lang}
        id={'Round-' + lang}
        component={Round}
        durationInFrames={(tl as unknown as RoundTimeline).total}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={{ tl: tl as unknown as RoundTimeline }}
      />
    ))}
    {/* «تبيان بتسع أسئلة»: the business model canvas, narrated by Arlo (film/scripts/explain.py) */}
    {([['ar', explainAr], ['en', explainEn]] as const).map(([lang, tl]) => (
      <Composition
        key={'explain-' + lang}
        id={'Explain-' + lang}
        component={Explain}
        durationInFrames={(tl as unknown as ExplainTimeline).total}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={{ tl: tl as unknown as ExplainTimeline }}
      />
    ))}
  </>
);
