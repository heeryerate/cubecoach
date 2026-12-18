/** The timer as a pure state machine. Times are milliseconds on one clock (performance.now()). */
export const HOLD_MS = 300;
export const INSPECTION_MS = 15000;

export type State =
  | { phase: 'idle' }
  | { phase: 'inspecting'; inspectStart: number }
  | { phase: 'holding'; since: number; inspectStart?: number }
  | { phase: 'ready'; inspectStart?: number }
  | { phase: 'running'; start: number }
  | { phase: 'stopped'; ms: number }; // the stopping key or finger is still down

export type Input = { type: 'press' | 'release' | 'tick' | 'cancel'; t: number };

export const IDLE: State = { phase: 'idle' };

export function step(s: State, e: Input, inspection: boolean): State {
  if (e.type === 'cancel') return s.phase === 'running' ? s : IDLE; // losing focus must not lose a solve
  switch (s.phase) {
    case 'idle':
      if (e.type !== 'press') return s;
      return inspection ? { phase: 'inspecting', inspectStart: e.t } : { phase: 'holding', since: e.t };
    case 'inspecting':
      return e.type === 'press' ? { phase: 'holding', since: e.t, inspectStart: s.inspectStart } : s;
    case 'holding': {
      const held = e.t - s.since >= HOLD_MS;
      if (e.type === 'release') {
        if (held) return { phase: 'running', start: e.t };
        return s.inspectStart === undefined ? IDLE : { phase: 'inspecting', inspectStart: s.inspectStart };
      }
      return e.type === 'tick' && held ? { phase: 'ready', inspectStart: s.inspectStart } : s;
    }
    case 'ready':
      return e.type === 'release' ? { phase: 'running', start: e.t } : s;
    case 'running':
      // Whole hundredths, rounded down, as competition timers show them.
      return e.type === 'press' ? { phase: 'stopped', ms: Math.floor((e.t - s.start) / 10) * 10 } : s;
    case 'stopped':
      return e.type === 'release' ? IDLE : s;
  }
}
