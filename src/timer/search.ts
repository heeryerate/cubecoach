let search: Promise<typeof import('cubing/search')> | undefined;
/** The solvers. Scrambles and the fast solvers share one worker, so this setting must come before both. */
export function loadSearch(): Promise<typeof import('cubing/search')> {
  search ??= import('cubing/search').then((s) => {
    // The default order first asks for a file that a bundled build does not have.
    s.setSearchDebug({ logPerf: false, prioritizeEsbuildWorkaroundForWorkerInstantiation: true });
    return s;
  });
  search.catch(() => { search = undefined; }); // let a failed download be retried
  return search;
}
