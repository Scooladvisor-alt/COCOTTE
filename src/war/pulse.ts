// Un battement régulier que le navigateur n'endort pas quand l'onglet passe derrière. Les minuteries d'une
// page cachée finissent par ne sonner qu'une fois par minute : le joueur qui attend un adversaire en lisant
// autre chose deviendrait injoignable. Celles d'un petit programme à part (Worker) gardent leur rythme.
export function pulse(ms: number, beat: () => void): () => void {
  let worker: Worker | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  const plain = () => {
    worker?.terminate();
    worker = null;
    timer ??= setInterval(beat, ms);
  };
  try {
    const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${ms | 0})`], { type: 'text/javascript' }));
    worker = new Worker(url);
    let known = false;
    worker.onmessage = () => {
      if (!known) URL.revokeObjectURL(url);
      known = true;
      beat();
    };
    worker.onerror = plain;
  } catch {
    plain();
  }
  return () => {
    worker?.terminate();
    worker = null;
    if (timer) clearInterval(timer);
    timer = null;
  };
}
