/**
 * WORLD · Phase 0 — THE LANES (docs/lego/world-pack/LANES.md): which paths each lane owns. Pure: `overlaps` finds two lanes owning one path, `outside` lists the files of a diff that a lane does not own (the reviewer rejects such a PR). An owned path ending in `/**`
 * is a folder (everything under it); any other is one exact file. Owned by Phase 0 only.
 */
export interface Lane {
  id: string;
  /** 1 or 2: the fan-out round (ten lanes at a time) */
  round: 1 | 2;
  title: string;
  owns: string[];
  reads: string[];
}

const folder = (p: string) => (p.endsWith("/**") ? p.slice(0, -2) : null);

/** Does the owned path `own` cover the file `file`? */
export function covers(own: string, file: string): boolean {
  const f = folder(own);
  return f ? file.startsWith(f) : file === own;
}

/** The files of `changed` that `lane` does not own. */
export function outside(lane: Lane, changed: readonly string[]): string[] {
  return changed.filter((f) => !lane.owns.some((o) => covers(o, f)));
}

/** Pairs of lanes where one owns a path the other covers (a folder inside a folder, or the same file). */
export function overlaps(lanes: readonly Lane[]): { a: string; b: string; path: string }[] {
  const out: { a: string; b: string; path: string }[] = [];
  for (let i = 0; i < lanes.length; i++)
    for (let j = i + 1; j < lanes.length; j++)
      for (const p of lanes[i]!.owns)
        for (const q of lanes[j]!.owns) {
          const [pf, qf] = [folder(p), folder(q)];
          const hit = pf && qf ? pf.startsWith(qf) || qf.startsWith(pf) : pf ? q.startsWith(pf) : qf ? p.startsWith(qf) : p === q;
          if (hit) out.push({ a: lanes[i]!.id, b: lanes[j]!.id, path: p === q ? p : `${p} ~ ${q}` });
        }
  return out;
}
