// Searches for a short solution in a worker of its own, because a search can run on for minutes:
// whoever started it stops the whole worker. Scrambles use another worker and never wait for this one.
import { puzzleById } from '../puzzles';
import { loadSearch } from '../timer/search';
import { kpuzzleFor } from './kpuzzle';
import { turnsOf } from './turns';

addEventListener('message', async ({ data }: MessageEvent<{ id: string; alg: string }>) => {
  try {
    const type = puzzleById(data.id)!, kpuzzle = await kpuzzleFor(type), turns = turnsOf(type, kpuzzle);
    const found = await (await loadSearch()).experimentalSolveTwips(kpuzzle, kpuzzle.defaultPattern().applyAlg(data.alg),
      { generatorMoves: [...turns.main, ...(turns.inner ?? [])] });
    postMessage({ found: found.toString() });
  } catch (e) { postMessage({ error: String(e) }); }
});
