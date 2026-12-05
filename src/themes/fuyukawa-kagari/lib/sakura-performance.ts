export type SakuraTier = "high" | "medium" | "low" | "off";

export interface SakuraTierProfile {
  readonly particles: number;
  readonly maxDpr: number;
  readonly sway: boolean;
  readonly rotation: boolean;
  readonly shadow: boolean;
}

export interface SakuraCapabilities {
  viewportWidth?: number;
  devicePixelRatio?: number;
  hardwareConcurrency?: number;
  deviceMemory?: number;
  saveData?: boolean;
  reducedMotion?: boolean;
}

export interface SakuraResolutionOptions {
  preference?: string | null;
  manualEnable?: boolean;
}

export interface FrameTimeMonitorOptions {
  windowSize?: number;
  thresholdMs?: number;
  sustainedMs?: number;
  warmupMs?: number;
}

export const SAKURA_TIER_ORDER = Object.freeze(["high", "medium", "low", "off"] as const);

export const SAKURA_TIER_PROFILES: Readonly<Record<SakuraTier, SakuraTierProfile>> = Object.freeze({
  high: Object.freeze({ particles: 16, maxDpr: 1.5, sway: true, rotation: true, shadow: true }),
  medium: Object.freeze({ particles: 10, maxDpr: 1.25, sway: true, rotation: false, shadow: false }),
  low: Object.freeze({ particles: 4, maxDpr: 1, sway: false, rotation: false, shadow: false }),
  off: Object.freeze({ particles: 0, maxDpr: 1, sway: false, rotation: false, shadow: false })
});

const rank = (tier: SakuraTier): number => SAKURA_TIER_ORDER.indexOf(tier);

export function lowerSakuraTier(tier: SakuraTier): SakuraTier {
  const index = rank(tier);
  return SAKURA_TIER_ORDER[Math.min(SAKURA_TIER_ORDER.length - 1, index + 1)] ?? "off";
}

export function limitSakuraTier(tier: SakuraTier, ceiling: SakuraTier): SakuraTier {
  return rank(tier) >= rank(ceiling) ? tier : ceiling;
}

export function chooseSakuraTier({
  viewportWidth = 1280,
  hardwareConcurrency,
  deviceMemory,
  saveData = false,
  reducedMotion = false
}: SakuraCapabilities = {}): SakuraTier {
  if (saveData || reducedMotion) return "off";

  const width = Number(viewportWidth) || 0;
  const cores = Number(hardwareConcurrency) || 0;
  const memory = Number(deviceMemory) || 0;

  if (width <= 480 || (cores > 0 && cores <= 2) || (memory > 0 && memory <= 2)) return "low";
  if (width <= 900 || (cores > 0 && cores <= 4) || (memory > 0 && memory <= 4)) return "medium";
  return "high";
}

export function resolveSakuraTier(
  capabilities?: SakuraCapabilities,
  { preference = null, manualEnable = false }: SakuraResolutionOptions = {}
): SakuraTier {
  if (preference === "0") return "off";
  if (capabilities?.reducedMotion || capabilities?.saveData) {
    return preference === "1" || manualEnable ? "low" : "off";
  }
  return chooseSakuraTier(capabilities);
}

export function createFrameTimeMonitor({
  windowSize = 60,
  thresholdMs = 24,
  sustainedMs = 2000,
  warmupMs = 1500
}: FrameTimeMonitorOptions = {}) {
  const samples: number[] = [];
  let overBudgetSince: number | null = null;
  let degraded = false;
  let warmupStartedAt: number | null = null;
  let warmupComplete = false;

  return {
    record(frameMs: number, nowMs: number): boolean {
      if (degraded || !Number.isFinite(frameMs) || frameMs < 0 || !Number.isFinite(nowMs)) return degraded;
      if (!warmupComplete) {
        if (warmupStartedAt === null) warmupStartedAt = nowMs;
        if (nowMs - warmupStartedAt < warmupMs) return false;
        warmupComplete = true;
      }
      samples.push(frameMs);
      if (samples.length > windowSize) samples.shift();
      const average = samples.reduce((sum, value) => sum + value, 0) / samples.length;
      if (average > thresholdMs) {
        if (overBudgetSince === null) overBudgetSince = nowMs;
        else if (nowMs - overBudgetSince >= sustainedMs) degraded = true;
      } else {
        overBudgetSince = null;
      }
      return degraded;
    },
    average(): number {
      return samples.length ? samples.reduce((sum, value) => sum + value, 0) / samples.length : 0;
    },
    reset({ preserveWarmup = false }: { preserveWarmup?: boolean } = {}): void {
      samples.length = 0;
      overBudgetSince = null;
      degraded = false;
      if (!preserveWarmup || !warmupComplete) {
        warmupStartedAt = null;
        warmupComplete = false;
      }
    }
  };
}
