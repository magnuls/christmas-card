export const BPM = 120

const BEAT = 60 / BPM
const AHEAD = 0.3
const SEMITONE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const CHORDS = {
  C: { bass: ['C3', 'G2'], pad: ['C4', 'E4', 'G4'] },
  F: { bass: ['F3', 'C3'], pad: ['C4', 'F4', 'A4'] },
  G: { bass: ['G2', 'D3'], pad: ['B3', 'D4', 'G4'] },
  D: { bass: ['D3', 'A2'], pad: ['D4', 'F#4', 'A4'] },
}

const parse = (text) =>
  text
    .split(/[\s|]+/)
    .filter(Boolean)
    .map((token) => {
      const [pitch, beats] = token.split(':')
      return [pitch === '-' ? null : pitch, Number(beats)]
    })

const chorus = `
  E5:1 E5:1 E5:2 | E5:1 E5:1 E5:2 | E5:1 G5:1 C5:1.5 D5:0.5 | E5:4 |
  F5:1 F5:1 F5:1.5 F5:0.5 | F5:1 E5:1 E5:1 E5:0.5 E5:0.5 | E5:1 D5:1 D5:1 E5:1 | D5:2 G5:2 |
  E5:1 E5:1 E5:2 | E5:1 E5:1 E5:2 | E5:1 G5:1 C5:1.5 D5:0.5 | E5:4 |
  F5:1 F5:1 F5:1.5 F5:0.5 | F5:1 E5:1 E5:1 E5:0.5 E5:0.5 | G5:1 G5:1 F5:1 D5:1 | C5:4 |
`

const verse = `
  G4:1 E5:1 D5:1 C5:1 | G4:3 G4:0.5 G4:0.5 | G4:1 E5:1 D5:1 C5:1 | A4:3 -:1 |
  A4:1 F5:1 E5:1 D5:1 | B4:3 -:1 | G5:1 G5:1 F5:1 D5:1 | E5:3 -:1 |
  G4:1 E5:1 D5:1 C5:1 | G4:4 | G4:1 E5:1 D5:1 C5:1 | A4:3 A4:1 |
  A4:1 F5:1 E5:1 D5:1 | G5:1 G5:1 G5:1 G5:1 | A5:1 G5:1 F5:1 D5:1 | C5:2 G5:2 |
`

const chords = parse(`
  C:4 C:4 C:4 C:4 F:4 C:4 D:4 G:4 C:4 C:4 C:4 C:4 F:4 C:4 G:4 C:4
  C:4 C:4 C:4 F:4 F:4 G:4 G:4 C:4 C:4 C:4 C:4 F:4 F:4 C:4 G:4 C:4
`)

export const SONG = {
  key: 'C',
  sections: ['chorus', 'verse'],
  lead: parse(chorus + verse),
  bass: chords.flatMap(([name]) => CHORDS[name].bass.map((pitch) => [pitch, 2])),
  chords,
}

export const LOOP_BEATS = SONG.lead.reduce((sum, [, beats]) => sum + beats, 0)

const hz = (name) =>
  440 * 2 ** ((SEMITONE[name[0]] + (name[1] === '#') + 12 * (Number(name.slice(-1)) + 1) - 69) / 12)

const buildEvents = () => {
  const events = []
  const add = (voice, notes) => {
    let beat = 0
    for (const [pitch, beats] of notes) {
      if (pitch) events.push({ beat, voice, pitch, beats })
      beat += beats
    }
  }
  add('lead', SONG.lead)
  add('bass', SONG.bass)
  add('pad', SONG.chords)
  for (let beat = 0; beat < LOOP_BEATS; beat++) events.push({ beat, voice: 'bell' })
  return events.sort((a, b) => a.beat - b.beat)
}

const tone = (ctx, out, type, freq, time, peak, attack, decay) => {
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = type
  osc.frequency.value = freq
  gain.gain.setValueAtTime(0.0001, time)
  gain.gain.linearRampToValueAtTime(peak, time + attack)
  gain.gain.exponentialRampToValueAtTime(0.0001, time + decay)
  osc.connect(gain)
  gain.connect(out)
  osc.start(time)
  osc.stop(time + decay + 0.02)
}

const jingle = (ctx, out, noise, time, peak) => {
  const source = ctx.createBufferSource()
  const filter = ctx.createBiquadFilter()
  const gain = ctx.createGain()
  source.buffer = noise
  filter.type = 'bandpass'
  filter.frequency.value = 6500
  filter.Q.value = 4
  gain.gain.setValueAtTime(peak, time)
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.09)
  source.connect(filter)
  filter.connect(gain)
  gain.connect(out)
  source.start(time)
  source.stop(time + 0.1)
}

export function startCarol(ctx) {
  const master = ctx.createGain()
  const lowpass = ctx.createBiquadFilter()
  const compressor = ctx.createDynamicsCompressor()
  master.gain.value = 0.25
  lowpass.type = 'lowpass'
  lowpass.frequency.value = 8000
  master.connect(lowpass)
  lowpass.connect(compressor)
  compressor.connect(ctx.destination)

  const noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.1), ctx.sampleRate)
  const samples = noise.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1

  const play = (event, time) => {
    if (event.voice === 'bell') {
      jingle(ctx, master, noise, time, event.beat % 2 ? 0.22 : 0.12)
    } else if (event.voice === 'lead') {
      const freq = hz(event.pitch)
      const decay = 0.7 + 0.3 * event.beats
      tone(ctx, master, 'sine', freq, time, 0.5, 0.005, decay)
      tone(ctx, master, 'triangle', freq * 2, time, 0.14, 0.005, decay * 0.6)
      tone(ctx, master, 'sine', freq * 4, time, 0.04, 0.005, decay * 0.3)
    } else if (event.voice === 'bass') {
      tone(ctx, master, 'triangle', hz(event.pitch), time, 0.35, 0.01, event.beats * BEAT)
    } else {
      for (const pitch of CHORDS[event.pitch].pad) {
        tone(ctx, master, 'sine', hz(pitch), time, 0.07, 0.05, event.beats * BEAT)
      }
    }
  }

  const events = buildEvents()
  const startTime = ctx.currentTime + 0.1
  let index = 0
  let loop = 0

  const tick = () => {
    const now = ctx.currentTime
    for (;;) {
      const event = events[index]
      const time = startTime + (loop * LOOP_BEATS + event.beat) * BEAT
      if (time >= now + AHEAD) break
      if (time >= now) play(event, time)
      if (++index === events.length) {
        index = 0
        loop++
      }
    }
  }

  tick()
  const timer = setInterval(tick, 50)

  return {
    startTime,
    stop() {
      clearInterval(timer)
      const now = ctx.currentTime
      master.gain.setValueAtTime(master.gain.value, now)
      master.gain.linearRampToValueAtTime(0, now + 0.05)
    },
  }
}
