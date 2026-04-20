import type { PolarTable } from "./index.js";

// ---- UTILITIES FOR POLAR LOOKUP WITH BILINEAR INTERPOLATION ----

function lerp(x: number, x0: number, x1: number, y0: number, y1: number): number {
  if (x1 === x0) return y0;
  return y0 + ((x - x0) * (y1 - y0)) / (x1 - x0);
}

function getBoundingValues(value: number, keys: number[]): [number, number] {
  const sorted = [...keys].sort((a, b) => a - b);
  let lower = sorted[0];
  let upper = sorted[sorted.length - 1];

  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i] <= value) lower = sorted[i];
    if (sorted[i] >= value) {
      upper = sorted[i];
      break;
    }
  }

  return [lower, upper];
}

export function polarLookup(tws: number, twa: number, polarTable: PolarTable): number {
  let adjustedTwa = twa;
  if (adjustedTwa > 180) {
    adjustedTwa = 360 - adjustedTwa;
  }

  const twsKeys = Object.keys(polarTable).map(Number);
  if (twsKeys.length === 0) return 0;

  const [twsLow, twsHigh] = getBoundingValues(tws, twsKeys);

  const angleKeysLow = Object.keys(polarTable[twsLow] || {}).map(Number);
  const angleKeysHigh = Object.keys(polarTable[twsHigh] || {}).map(Number);

  if (angleKeysLow.length === 0 || angleKeysHigh.length === 0) return 0;

  const [twaLowL, twaHighL] = getBoundingValues(adjustedTwa, angleKeysLow);
  const [twaLowH, twaHighH] = getBoundingValues(adjustedTwa, angleKeysHigh);

  const vLL = polarTable[twsLow]?.[twaLowL] ?? 0;
  const vLH = polarTable[twsLow]?.[twaHighL] ?? vLL;
  const vHL = polarTable[twsHigh]?.[twaLowH] ?? 0;
  const vHH = polarTable[twsHigh]?.[twaHighH] ?? vHL;

  const vLow = lerp(adjustedTwa, twaLowL, twaHighL, vLL, vLH);
  const vHigh = lerp(adjustedTwa, twaLowH, twaHighH, vHL, vHH);

  return lerp(tws, twsLow, twsHigh, vLow, vHigh);
}
