// Pacing as data: a profile is an input, a timeline is an output.
// No engine timing is trusted here - durations are measured after render.

export const PROFILES = {
  'narration-v1': {
    name: 'narration-v1',
    locale: 'en-US',
    targetWpm: 155,
    pausesMs: {
      comma: 120,
      semicolon: 180,
      colon: 180,
      sentence: 200,
      question: 200,
      exclamation: 220,
      paragraph: 350,
      end: 0,
      reveal: 300,
    },
    rate: { base: 1, clamp: [0.85, 1.15] },
    emphasis: {
      moderate: { tempo: 0.97, volumeDb: 1 },
      strong: { tempo: 0.93, volumeDb: 2 },
    },
    finalSlowdown: 0.97,
  },
};

export function getProfile(name = 'narration-v1') {
  const profile = PROFILES[name];
  if (!profile) throw new Error(`unknown pace profile: ${name}`);
  return profile;
}

const BOUNDARY_BY_PUNCT = {
  '.': 'sentence',
  '!': 'exclamation',
  '?': 'question',
  ',': 'comma',
  ';': 'semicolon',
  ':': 'colon',
};

function splitSentences(source, locale) {
  try {
    return [...new Intl.Segmenter(locale, { granularity: 'sentence' }).segment(source)].map(
      ({ segment, index }) => ({ text: segment, index }),
    );
  } catch {
    const out = [];
    const re = /[^.!?]+[.!?]+|\S[^.!?]*$/g;
    let match;
    while ((match = re.exec(source))) out.push({ text: match[0], index: match.index });
    return out;
  }
}

// Boundary class comes from the text after the sentence, so a paragraph break
// is never mistaken for an ordinary full stop.
export function segmentText(text, locale = 'en-US') {
  const source = (text ?? '').trim();
  if (!source) return [];
  return splitSentences(source, locale)
    .map(({ text: raw, index }) => {
      const trimmed = raw.trim();
      if (!trimmed) return null;
      // Look only at the whitespace immediately after this sentence.
      const following = source.slice(index + raw.trimEnd().length);
      const gap = following.match(/^\s*/)[0];
      const rest = following.slice(gap.length);
      const punct = trimmed.match(/[.!?,;:]$/)?.[0];
      let boundary;
      if (!rest) boundary = 'end';
      else if (/\n[ \t]*\n/.test(gap)) boundary = 'paragraph';
      else boundary = BOUNDARY_BY_PUNCT[punct] ?? 'sentence';
      return { text: trimmed, boundary };
    })
    .filter(Boolean);
}

// Pure: text + profile -> timeline. Same inputs always give the same plan.
export function planPacing(text, profile = getProfile()) {
  const segments = segmentText(text, profile.locale);
  const [minTempo, maxTempo] = profile.rate.clamp;
  const clamp = (value) => Number(Math.min(maxTempo, Math.max(minTempo, value)).toFixed(3));
  const pauses = profile.pausesMs;

  return {
    profile,
    targetWpm: profile.targetWpm,
    segments: segments.map((segment, i) => {
      const last = i === segments.length - 1;
      let tempo = profile.rate.base;
      let volumeDb = 0;
      let emphasis = 'none';

      if (last) tempo *= profile.finalSlowdown;
      if (/!/.test(segment.text)) {
        emphasis = 'strong';
        tempo *= profile.emphasis.strong.tempo;
        volumeDb = profile.emphasis.strong.volumeDb;
      } else if (/\d/.test(segment.text)) {
        emphasis = 'moderate';
        tempo *= profile.emphasis.moderate.tempo;
        volumeDb = profile.emphasis.moderate.volumeDb;
      }

      return {
        index: i,
        text: segment.text,
        boundary: segment.boundary,
        pauseBeforeMs: last && segments.length > 1 ? pauses.reveal : 0,
        pauseAfterMs: last ? 0 : pauses[segment.boundary] ?? pauses.sentence,
        tempo: clamp(tempo),
        volumeDb,
        emphasis,
      };
    }),
  };
}

// Quality bands from the communication research: ~150 wpm, 10-15% silence.
export const QUALITY_BANDS = {
  wpm: [130, 180],
  silenceShare: [0.08, 0.18],
};

// Measured narration -> a verdict, so a bad cut is caught before delivery.
export function assessPacing(marks, totalMs) {
  const words = marks.reduce(
    (count, mark) => count + (mark.text ?? '').split(/\s+/).filter(Boolean).length,
    0,
  );
  const spoken = marks.reduce((sum, mark) => sum + (mark.skipped ? 0 : mark.durationMs ?? 0), 0);
  const wpm = spoken ? Math.round(words / (spoken / 60000)) : 0;
  const silenceShare = totalMs ? Math.round((1 - spoken / totalMs) * 1000) / 1000 : null;
  const warnings = [];
  if (wpm && (wpm < QUALITY_BANDS.wpm[0] || wpm > QUALITY_BANDS.wpm[1])) {
    warnings.push(`rate ${wpm} wpm outside ${QUALITY_BANDS.wpm.join('-')}`);
  }
  if (
    silenceShare !== null &&
    (silenceShare < QUALITY_BANDS.silenceShare[0] || silenceShare > QUALITY_BANDS.silenceShare[1])
  ) {
    warnings.push(`silence ${silenceShare} outside ${QUALITY_BANDS.silenceShare.join('-')}`);
  }
  return { wpm, silenceShare, warnings };
}

// Planning only: the real duration is measured from the rendered file.
export function estimateDurationMs(plan) {
  const words = plan.segments.reduce(
    (count, segment) => count + segment.text.split(/\s+/).filter(Boolean).length,
    0,
  );
  const speech = (words / plan.targetWpm) * 60000;
  const pauses = plan.segments.reduce((sum, segment) => sum + segment.pauseBeforeMs + segment.pauseAfterMs, 0);
  return Math.round(speech + pauses);
}
