const ERR = ":ERR";

export const failedSteps = (steps) => steps.filter((s) => s.includes(ERR)).map((s) => s.slice(0, s.indexOf(ERR)));

export function cleanCycles(log) {
  const clean = [];
  const dropped = [];
  for (const r of log) {
    const failed = failedSteps(r.steps || []);
    if (failed.length) dropped.push({ i: r.i, failed });
    else clean.push(r);
  }
  return { clean, dropped };
}

export function bestTiming(tries) {
  return {
    setMs: Math.min(...tries.map((t) => t.setMs)),
    getMs: Math.min(...tries.map((t) => t.getMs)),
    bytesInUse: Math.max(...tries.map((t) => t.bytesInUse)),
    same: tries.every((t) => t.same),
    tries,
  };
}
