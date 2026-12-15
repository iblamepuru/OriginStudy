// Normalized autocorrelation for steady, nearly periodic sounds, 80–800 Hz.
// Find the first strong period rather than a later harmonic. Reject silence/noise.
export function estimatePitch(x: Float32Array, rate: number) {
  const start = Math.floor(rate / 800),
    end = Math.ceil(rate / 80),
    n = x.length - end;
  if (n < end || start < 2) return null;
  let avg = 0;
  for (const sample of x) avg += sample;
  avg /= x.length;
  let energy = 0;
  for (let i = 0; i < n; i++) energy += (x[i] - avg) ** 2;
  if (Math.sqrt(energy / n) < 0.006) return null;
  const score = new Float32Array(end + 1);
  for (let lag = start - 1; lag <= end; lag++) {
    let dot = 0,
      other = 0;
    for (let i = 0; i < n; i++) {
      const y = x[i + lag] - avg;
      dot += (x[i] - avg) * y;
      other += y * y;
    }
    score[lag] = dot / Math.sqrt(energy * other || 1);
    if (lag > start && score[lag - 1] > 0.82 && score[lag - 1] > score[lag] && score[lag - 1] >= score[lag - 2]) {
      const a = score[lag - 2],
        b = score[lag - 1],
        c = score[lag];
      const period = lag - 1 + (0.5 * (a - c)) / (a - 2 * b + c);
      const hz = Math.round(rate / period);
      return hz >= 80 && hz <= 800 ? hz : null;
    }
  }
  return null;
}
