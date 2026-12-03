import { randomUUID } from "node:crypto";
import { DEFAULT_RAMP_IN_SEC } from "@shared/ipc/contracts";
import { IntervalScheduler } from "@main/workout/intervalScheduler";
import type { BleService } from "@main/ble/types";
import type { IntervalCursor } from "@main/workout/intervalScheduler";
import type {
  BleState,
  FitnessTestLiveState,
  StartWorkoutSessionRequest,
  WorkoutPauseReason,
  WorkoutLiveMetrics,
  WorkoutSessionLifecycle,
  WorkoutSessionState,
  WorkoutSessionSummary
} from "@shared/ipc/contracts";

type WorkoutPersistence = {
  workoutSessions: {
    create: (input: {
      id: string;
      workoutId: string | null;
      deviceId: string | null;
      startedAt: string;
      status: string;
      summaryJson: string;
    }) => void;
    updateStatus: (input: {
      id: string;
      status: string;
      endedAt?: string | null;
      summaryJson?: string;
    }) => void;
    deleteById: (id: string) => void;
  };
  workoutSessionEvents: {
    append: (input: {
      id: string;
      sessionId: string;
      eventType: string;
      payloadJson: string;
    }) => void;
  };
  workoutSessionTelemetry: {
    append: (input: {
      id: string;
      sessionId: string;
      elapsedSeconds: number;
      positionSec?: number | null;
      blockType: string;
      blockIndex: number;
      targetPowerWatts: number | null;
      targetResistancePercent: number | null;
      targetCadenceRpm: number | null;
      actualPowerWatts: number | null;
      actualCadenceRpm: number | null;
      actualHeartRateBpm: number | null;
      actualSpeedKmh: number | null;
      actualDistanceMeters: number | null;
      payloadJson: string;
    }) => void;
    getAverages: (sessionId: string) => {
      avgPowerWatts: number | null;
      avgCadenceRpm: number | null;
      avgHeartRateBpm: number | null;
      avgSpeedKmh: number | null;
      distanceMeters: number | null;
    };
    getSeries: (sessionId: string) => Array<{
      elapsedSec: number;
      actualPowerWatts: number | null;
      actualCadenceRpm: number | null;
      actualHeartRateBpm: number | null;
      actualSpeedKmh: number | null;
    }>;
  };
};

const createIdleState = (): WorkoutSessionState => ({
  sessionId: null,
  workoutId: null,
  deviceId: null,
  lifecycle: "idle",
  startedAt: null,
  pausedAt: null,
  endedAt: null,
  elapsedSec: 0,
  positionSec: 0,
  pauseReason: null,
  fitnessTest: null,
  currentIntervalIndex: null,
  intervalsTotal: 0,
  lastError: null,
  liveMetrics: null,
  intensityMultiplier: 1,
  rampDurationSec: DEFAULT_RAMP_IN_SEC
});

export type AutoPauseOptions = {
  /** Consecutive running seconds with no pedaling before the ride auto-pauses. */
  idleSec: number;
  /** Consecutive paused seconds of pedaling before an auto-pause resumes. */
  resumeSec: number;
};

export type ErgWorkoutEngineOptions = {
  /** false disables auto-pause/resume entirely. */
  autoPause?: AutoPauseOptions | false;
  /** The rider's ramp-in setting, read fresh at the start of each ride. */
  getRampInSec?: () => number;
};

export const defaultAutoPause: AutoPauseOptions = { idleSec: 10, resumeSec: 2 };

export class ErgWorkoutEngine {
  private readonly bleService: BleService;
  private readonly persistence: WorkoutPersistence;
  private state: WorkoutSessionState = createIdleState();
  private scheduler: IntervalScheduler | null = null;
  private tickTimer: NodeJS.Timeout | null = null;
  private sessionStartedAtMs: number | null = null;
  private pausedAtMs: number | null = null;
  private totalPausedMs = 0;
  private lastAppliedPowerWatts: number | null = null;
  private lastAppliedResistancePercent: number | null = null;
  private tickInFlight = false;
  private expectedNextTickAtMs: number | null = null;
  private lastElapsedSec = 0;
  private readonly maxTickDriftMs = 2500;
  private readonly maxElapsedJumpSec = 4;
  private readonly minIntensityMultiplier = 0.5;
  private readonly maxIntensityMultiplier = 1.5;
  private readonly maxRampDurationSec = 60;
  private readonly getRampInSec: () => number;
  // A live tile (power/cadence/speed/HR) reflects a real sensor reading only while a
  // fresh sample keeps arriving. Trainers and straps go quiet when you stop pedaling
  // or the signal drops rather than sending an explicit 0, so once a source hasn't
  // reported for this long we surface it as "no reading" (null → em dash) instead of
  // freezing the last value. Matters most while paused, where nothing else moves.
  private readonly staleTelemetryMs = 3000;
  private rampBlockIndex: number | null = null;
  private rampFromWatts: number | null = null;
  private forceRampReset = false;
  private latestTelemetry: {
    powerWatts: number | null;
    cadenceRpm: number | null;
    speedKmh: number | null;
    distanceMeters: number | null;
  } | null = null;
  private latestTelemetryAtMs: number | null = null;
  private latestHeartRateBpm: number | null = null;
  private latestHeartRateAtMs: number | null = null;
  private lastSeenTelemetryRef: BleState["liveTelemetry"] = null;
  private lastSeenHeartRateRef: BleState["heartRate"] = null;
  // Trainers may report a cumulative odometer via FTMS (source of truth for this ride
  // once seen); many never set that optional flag, so distance falls back to
  // integrating speed live, tick by tick. Both paths are baselined to the first
  // reading seen this session, so a trainer's persistent lifetime odometer doesn't
  // leak into a single ride's distance.
  private trainerDistanceBaselineMeters: number | null = null;
  private fallbackDistanceMeters = 0;
  private sessionDistanceMeters = 0;
  private hasDistanceReading = false;
  private lastEndReason: string | null = null;
  // Workout cursor = ride clock + this offset. Zero until the rider seeks; a seek
  // rewrites it so the cursor jumps while the clock (moving time) stays honest.
  private positionOffsetSec = 0;
  private readonly autoPause: AutoPauseOptions | false;
  // Auto-pause arms only once the rider has pedaled since the session started or
  // last resumed, so climbing onto the bike after pressing Start doesn't pause it.
  private pedalingSeenSinceRun = false;
  private idleRunningSec = 0;
  private pedalingPausedSec = 0;
  private readonly autoResumeMinCadenceRpm = 30;
  private readonly autoResumeMinPowerWatts = 30;
  private readonly terminalLifecycles = new Set<WorkoutSessionLifecycle>(["stopped", "completed", "degraded", "error"]);
  private listeners = new Set<(state: WorkoutSessionState) => void>();

  constructor(bleService: BleService, persistence: WorkoutPersistence, options: ErgWorkoutEngineOptions = {}) {
    this.bleService = bleService;
    this.persistence = persistence;
    this.autoPause = options.autoPause === undefined ? defaultAutoPause : options.autoPause;
    this.getRampInSec = options.getRampInSec ?? (() => DEFAULT_RAMP_IN_SEC);
    this.bleService.subscribeState((bleState) => {
      const nowMs = Date.now();
      // subscribeState fires on every BLE state change, not only telemetry updates.
      // The BLE layer swaps in a fresh liveTelemetry / heartRate object for each new
      // sample and leaves the reference untouched otherwise, so an identity change is
      // our "a new reading landed" signal — used to age out stale tiles below.
      if (bleState.liveTelemetry !== this.lastSeenTelemetryRef) {
        this.lastSeenTelemetryRef = bleState.liveTelemetry ?? null;
        this.latestTelemetry = bleState.liveTelemetry
          ? {
              powerWatts: bleState.liveTelemetry.powerWatts,
              cadenceRpm: bleState.liveTelemetry.cadenceRpm,
              speedKmh: bleState.liveTelemetry.speedKmh,
              distanceMeters: bleState.liveTelemetry.distanceMeters
            }
          : null;
        this.latestTelemetryAtMs = bleState.liveTelemetry ? nowMs : null;
      }
      if (bleState.heartRate !== this.lastSeenHeartRateRef) {
        this.lastSeenHeartRateRef = bleState.heartRate ?? null;
        this.latestHeartRateBpm = bleState.heartRate?.bpm ?? null;
        this.latestHeartRateAtMs = bleState.heartRate ? nowMs : null;
      }
      if (
        this.state.sessionId &&
        (this.state.lifecycle === "running" || this.state.lifecycle === "paused") &&
        (bleState.lifecycle === "disconnected" || bleState.lifecycle === "error")
      ) {
        void this.handleDisconnectFailsafe(bleState.lifecycle);
      }
    });
  }

  private emitState(next: WorkoutSessionState): void {
    this.state = next;
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  private patchState(next: Partial<WorkoutSessionState>): void {
    this.emitState({
      ...this.state,
      ...next
    });
  }

  private requireActiveSession(sessionId: string): void {
    if (!this.state.sessionId || this.state.sessionId !== sessionId) {
      throw new Error(`Session not active: ${sessionId}`);
    }
  }

  private getElapsedSec(nowMs: number): number {
    if (!this.sessionStartedAtMs) {
      return 0;
    }
    const rawElapsed = Math.max(0, Math.floor((nowMs - this.sessionStartedAtMs - this.totalPausedMs) / 1000));
    if (rawElapsed < this.lastElapsedSec) {
      return this.lastElapsedSec;
    }
    return rawElapsed;
  }

  private persistEvent(eventType: string, payload: Record<string, unknown>): void {
    if (!this.state.sessionId) {
      return;
    }
    this.persistence.workoutSessionEvents.append({
      id: randomUUID(),
      sessionId: this.state.sessionId,
      eventType,
      payloadJson: JSON.stringify(payload)
    });
  }

  private persistTelemetry(metrics: WorkoutLiveMetrics): void {
    if (!this.state.sessionId) {
      return;
    }
    this.persistence.workoutSessionTelemetry.append({
      id: randomUUID(),
      sessionId: this.state.sessionId,
      elapsedSeconds: metrics.elapsedSec,
      positionSec: metrics.positionSec,
      blockType: metrics.blockKind,
      blockIndex: metrics.blockIndex,
      targetPowerWatts: metrics.targetPowerWatts,
      targetResistancePercent: metrics.targetResistancePercent,
      targetCadenceRpm: metrics.targetCadenceRpm,
      actualPowerWatts: metrics.actualPowerWatts,
      actualCadenceRpm: metrics.actualCadenceRpm,
      actualHeartRateBpm: metrics.actualHeartRateBpm,
      actualSpeedKmh: metrics.actualSpeedKmh,
      actualDistanceMeters: metrics.actualDistanceMeters,
      payloadJson: JSON.stringify(metrics)
    });
  }

  private stopTicking(): void {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  private async applyTargets(metrics: WorkoutLiveMetrics): Promise<void> {
    const deviceId = this.state.deviceId;
    if (!deviceId) {
      return;
    }
    if (
      metrics.targetPowerWatts !== this.lastAppliedPowerWatts ||
      metrics.targetResistancePercent !== this.lastAppliedResistancePercent
    ) {
      await this.bleService.applyErgTarget(deviceId, {
        targetPowerWatts: metrics.targetPowerWatts,
        targetResistancePercent: metrics.targetResistancePercent
      });
      this.lastAppliedPowerWatts = metrics.targetPowerWatts;
      this.lastAppliedResistancePercent = metrics.targetResistancePercent;
    }
  }

  private async completeSession(lifecycle: WorkoutSessionLifecycle, reason: string): Promise<void> {
    if (!this.state.sessionId) {
      return;
    }
    this.stopTicking();
    this.expectedNextTickAtMs = null;
    this.tickInFlight = false;
    this.lastEndReason = reason;
    const endedAt = new Date().toISOString();
    this.persistence.workoutSessions.updateStatus({
      id: this.state.sessionId,
      status: lifecycle,
      endedAt,
      summaryJson: JSON.stringify({
        reason,
        elapsedSec: this.state.elapsedSec,
        positionSec: this.state.positionSec,
        currentIntervalIndex: this.state.currentIntervalIndex
      })
    });
    this.persistEvent("session-finalized", { lifecycle, reason });
    this.patchState({
      lifecycle,
      endedAt,
      pauseReason: null
    });
    this.scheduler = null;
  }

  // A live actual is real only while its sensor keeps reporting. Once a source has
  // been silent past staleTelemetryMs — you stopped pedaling, or the signal dropped —
  // surface it as "no reading" (null) rather than the frozen last value. The held
  // last-known reading stays in this.latestTelemetry so it can recover instantly.
  private resolveActuals(nowMs: number): {
    telemetry: ErgWorkoutEngine["latestTelemetry"];
    powerWatts: number | null;
    cadenceRpm: number | null;
    speedKmh: number | null;
    heartRateBpm: number | null;
  } {
    const telemetryFresh =
      this.latestTelemetryAtMs !== null && nowMs - this.latestTelemetryAtMs <= this.staleTelemetryMs;
    const heartRateFresh =
      this.latestHeartRateAtMs !== null && nowMs - this.latestHeartRateAtMs <= this.staleTelemetryMs;
    const telemetry = telemetryFresh ? this.latestTelemetry : null;
    return {
      telemetry,
      powerWatts: telemetry?.powerWatts ?? null,
      cadenceRpm: telemetry?.cadenceRpm ?? null,
      speedKmh: telemetry?.speedKmh ?? null,
      heartRateBpm: heartRateFresh ? this.latestHeartRateBpm : null
    };
  }

  // While paused, keep the live tiles (HR, cadence, power, speed) tracking the sensor
  // stream, but hold everything the rider controls: elapsed clock, interval cursor,
  // and target tiles stay put, and no ERG control-point write goes out. Target tiles
  // hold their last programmed value; live tiles that go quiet fall to "no reading".
  private tickPaused(): void {
    if (!this.scheduler) {
      return;
    }
    const nowMs = Date.now();
    const frozenElapsedSec = this.lastElapsedSec;
    const positionSec = this.state.positionSec;
    const held = this.state.liveMetrics;
    const cursor = this.scheduler.locate(positionSec);
    const actuals = this.resolveActuals(nowMs);
    const metrics: WorkoutLiveMetrics = {
      timestamp: new Date().toISOString(),
      elapsedSec: frozenElapsedSec,
      positionSec,
      blockIndex: held?.blockIndex ?? cursor?.index ?? this.state.currentIntervalIndex ?? 0,
      blockKind: held?.blockKind ?? cursor?.interval.kind ?? "work",
      targetPowerWatts: held?.targetPowerWatts ?? null,
      targetResistancePercent: held?.targetResistancePercent ?? null,
      targetCadenceRpm: held?.targetCadenceRpm ?? cursor?.interval.targetCadenceRpm ?? null,
      actualPowerWatts: actuals.powerWatts,
      actualCadenceRpm: actuals.cadenceRpm,
      actualHeartRateBpm: actuals.heartRateBpm,
      actualSpeedKmh: actuals.speedKmh,
      // Distance is frozen — a paused rider isn't covering ground.
      actualDistanceMeters: held?.actualDistanceMeters ?? (this.hasDistanceReading ? this.sessionDistanceMeters : null)
    };
    this.patchState({ liveMetrics: metrics });
    this.maybeAutoResume(actuals);
  }

  // Pedaling at all: any cadence or power. Used to arm and trigger auto-pause.
  private isPedaling(actuals: { cadenceRpm: number | null; powerWatts: number | null }): boolean {
    return (actuals.cadenceRpm ?? 0) > 0 || (actuals.powerWatts ?? 0) > 0;
  }

  // Pedaling with intent, for auto-resume: a flywheel spinning down shouldn't count.
  // Falls back to power when the trainer reports no cadence.
  private isPedalingToResume(actuals: { cadenceRpm: number | null; powerWatts: number | null }): boolean {
    if (actuals.cadenceRpm !== null) {
      return actuals.cadenceRpm >= this.autoResumeMinCadenceRpm;
    }
    return (actuals.powerWatts ?? 0) >= this.autoResumeMinPowerWatts;
  }

  private async maybeAutoPause(actuals: { cadenceRpm: number | null; powerWatts: number | null }): Promise<void> {
    if (!this.autoPause || !this.state.sessionId || this.state.lifecycle !== "running") {
      return;
    }
    if (this.isPedaling(actuals)) {
      this.pedalingSeenSinceRun = true;
      this.idleRunningSec = 0;
      return;
    }
    if (!this.pedalingSeenSinceRun) {
      return;
    }
    this.idleRunningSec += 1;
    if (this.idleRunningSec >= this.autoPause.idleSec) {
      await this.pause(this.state.sessionId, "auto");
    }
  }

  private maybeAutoResume(actuals: { cadenceRpm: number | null; powerWatts: number | null }): void {
    if (!this.autoPause || !this.state.sessionId || this.state.pauseReason !== "auto") {
      return;
    }
    this.pedalingPausedSec = this.isPedalingToResume(actuals) ? this.pedalingPausedSec + 1 : 0;
    if (this.pedalingPausedSec >= this.autoPause.resumeSec) {
      this.pedalingPausedSec = 0;
      const sessionId = this.state.sessionId;
      this.persistEvent("auto-resume", { positionSec: this.state.positionSec });
      void this.resume(sessionId).catch((error) => {
        console.error("[ErgWorkoutEngine] auto-resume failed:", error);
      });
    }
  }

  // Interval targets for a cursor, scaled by the intensity multiplier, before the
  // block-entry ramp smoother is applied.
  private scaledTargetsFor(cursor: IntervalCursor): {
    targetPowerWatts: number | null;
    targetResistancePercent: number | null;
  } {
    const intensityMultiplier = this.state.intensityMultiplier;
    return {
      // cursor.targetPowerWatts is already interpolated for ramp intervals
      // (targetPowerWattsEnd set); flat blocks pass through unchanged.
      targetPowerWatts:
        cursor.targetPowerWatts !== null ? Math.max(0, Math.round(cursor.targetPowerWatts * intensityMultiplier)) : null,
      targetResistancePercent:
        cursor.interval.targetResistancePercent !== null
          ? Math.min(100, Math.max(0, Math.round(cursor.interval.targetResistancePercent * intensityMultiplier)))
          : null
    };
  }

  private async tick(): Promise<void> {
    if (!this.scheduler || this.tickInFlight) {
      return;
    }
    if (this.state.lifecycle === "paused") {
      this.tickPaused();
      return;
    }
    if (this.state.lifecycle !== "running") {
      return;
    }
    this.tickInFlight = true;
    try {
      const nowMs = Date.now();
      if (this.expectedNextTickAtMs !== null) {
        const driftMs = nowMs - this.expectedNextTickAtMs;
        if (Math.abs(driftMs) > this.maxTickDriftMs) {
          this.persistEvent("tick-drift-detected", { driftMs });
        }
      }
      const elapsedSecRaw = this.getElapsedSec(nowMs);
      const elapsedJump = elapsedSecRaw - this.lastElapsedSec;
      const elapsedSec = elapsedJump > this.maxElapsedJumpSec ? this.lastElapsedSec + this.maxElapsedJumpSec : elapsedSecRaw;
      if (elapsedJump > this.maxElapsedJumpSec) {
        this.persistEvent("tick-elapsed-clamped", {
          elapsedSecRaw,
          previousElapsedSec: this.lastElapsedSec,
          clampedElapsedSec: elapsedSec
        });
      }
      const deltaSec = Math.max(0, elapsedSec - this.lastElapsedSec);
      this.lastElapsedSec = elapsedSec;
      const positionSec = Math.max(0, elapsedSec + this.positionOffsetSec);
      const cursor = this.scheduler.locate(positionSec);

      if (!cursor) {
        // The scheduler reports "past the end" the instant the cursor reaches the
        // total duration, so this tick's values (e.g. 3960 for a 66:00 workout)
        // are never patched into state before we bail. Snap the cursor to the end
        // and the clock to match, so an un-seeked ride records 66:00, not 65:59 —
        // the clock also feeds Strava elapsed_time and "actually did".
        const totalSec = this.scheduler.getTotalDurationSec();
        this.patchState({
          elapsedSec: Math.max(0, totalSec - this.positionOffsetSec),
          positionSec: totalSec
        });
        await this.completeSession("completed", "all-intervals-finished");
        await this.safeErgStop();
        return;
      }

      const { targetPowerWatts: blockTargetPowerWatts, targetResistancePercent: scaledTargetResistancePercent } =
        this.scaledTargetsFor(cursor);

      if (cursor.index !== this.rampBlockIndex || this.forceRampReset) {
        this.rampFromWatts = this.forceRampReset ? 0 : this.lastAppliedPowerWatts ?? 0;
        this.rampBlockIndex = cursor.index;
        this.forceRampReset = false;
      }

      const rampDurationSec = this.state.rampDurationSec;
      let scaledTargetPowerWatts = blockTargetPowerWatts;
      if (
        blockTargetPowerWatts !== null &&
        this.rampFromWatts !== null &&
        rampDurationSec > 0 &&
        cursor.elapsedInIntervalSec < rampDurationSec
      ) {
        const progress = cursor.elapsedInIntervalSec / rampDurationSec;
        scaledTargetPowerWatts = Math.round(this.rampFromWatts + (blockTargetPowerWatts - this.rampFromWatts) * progress);
      }

      const actuals = this.resolveActuals(nowMs);
      const metrics: WorkoutLiveMetrics = {
        timestamp: new Date().toISOString(),
        elapsedSec,
        positionSec,
        blockIndex: cursor.index,
        blockKind: cursor.interval.kind,
        targetPowerWatts: scaledTargetPowerWatts,
        targetResistancePercent: scaledTargetResistancePercent,
        // Display-only cadence target; not scaled by intensity, no control-point write.
        // Free-ride blocks (targetPowerWatts null + targetResistancePercent 0) fall
        // through applyTargets() to FTMS Set Target Resistance Level (slope mode).
        targetCadenceRpm: cursor.interval.targetCadenceRpm ?? null,
        actualPowerWatts: actuals.powerWatts,
        actualCadenceRpm: actuals.cadenceRpm,
        actualHeartRateBpm: actuals.heartRateBpm,
        actualSpeedKmh: actuals.speedKmh,
        actualDistanceMeters: this.updateDistance(deltaSec, actuals.telemetry)
      };

      let applyTargetsError: string | null = null;
      try {
        await this.applyTargets(metrics);
      } catch (error) {
        // A failed/timed-out target push (flaky control-point write) shouldn't stop
        // reporting live power/cadence/elapsed time, which arrive independently over
        // the indoor-bike-data notification stream.
        applyTargetsError = error instanceof Error ? error.message : "Unknown ERG target error";
        console.error("[ErgWorkoutEngine] apply targets failed:", error);
        this.persistEvent("apply-targets-failed", { message: applyTargetsError });
      }

      this.persistTelemetry(metrics);
      this.patchState({
        elapsedSec,
        positionSec,
        currentIntervalIndex: cursor.index,
        liveMetrics: metrics,
        lastError: applyTargetsError
      });
      await this.maybeAutoPause(actuals);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown workout engine error";
      console.error("[ErgWorkoutEngine] tick failure:", error);
      this.persistEvent("tick-failure", { message });
      await this.completeSession("error", "tick-failure");
      this.patchState({ lastError: message });
      await this.safeErgStop();
    } finally {
      this.expectedNextTickAtMs = Date.now() + 1000;
      this.tickInFlight = false;
    }
  }

  private updateDistance(deltaSec: number, telemetry: ErgWorkoutEngine["latestTelemetry"]): number | null {
    const trainerDistanceMeters = telemetry?.distanceMeters ?? null;
    if (trainerDistanceMeters !== null) {
      if (this.trainerDistanceBaselineMeters === null) {
        this.trainerDistanceBaselineMeters = trainerDistanceMeters;
      }
      this.sessionDistanceMeters = Math.max(0, trainerDistanceMeters - this.trainerDistanceBaselineMeters);
      this.hasDistanceReading = true;
    } else if (this.trainerDistanceBaselineMeters === null) {
      const speedKmh = telemetry?.speedKmh ?? null;
      if (speedKmh !== null) {
        this.fallbackDistanceMeters += (speedKmh * 1000 * deltaSec) / 3600;
        this.sessionDistanceMeters = this.fallbackDistanceMeters;
        this.hasDistanceReading = true;
      }
    }
    return this.hasDistanceReading ? this.sessionDistanceMeters : null;
  }

  private async safeErgStop(): Promise<void> {
    const deviceId = this.state.deviceId;
    if (!deviceId) {
      return;
    }
    try {
      await this.bleService.safeErgStop(deviceId);
    } catch (error) {
      console.error("[ErgWorkoutEngine] safe stop failed:", error);
      this.persistEvent("safe-stop-failed", { message: "Failed to transmit safe stop over BLE" });
    }
  }

  private async safeStartOrResume(): Promise<void> {
    const deviceId = this.state.deviceId;
    if (!deviceId) {
      return;
    }
    try {
      await this.bleService.startOrResume(deviceId);
    } catch (error) {
      console.error("[ErgWorkoutEngine] start-or-resume failed:", error);
      this.persistEvent("start-or-resume-failed", {
        message: error instanceof Error ? error.message : "Unknown error"
      });
    }
  }

  private async pauseErg(): Promise<void> {
    const deviceId = this.state.deviceId;
    if (!deviceId) {
      return;
    }
    try {
      await this.bleService.stopOrPause(deviceId, "pause");
    } catch (error) {
      console.error("[ErgWorkoutEngine] pause failed:", error);
      this.persistEvent("pause-failed", {
        message: error instanceof Error ? error.message : "Unknown error"
      });
    }
  }

  private async handleDisconnectFailsafe(disconnectLifecycle: "disconnected" | "error"): Promise<void> {
    if (!this.state.sessionId || this.state.lifecycle === "degraded" || this.state.lifecycle === "stopped") {
      return;
    }
    this.persistEvent("disconnect-failsafe", { disconnectLifecycle });
    await this.completeSession("degraded", "ble-disconnect-failsafe");
    await this.safeErgStop();
  }

  async start(request: StartWorkoutSessionRequest): Promise<string> {
    if (this.state.lifecycle === "running" || this.state.lifecycle === "paused") {
      throw new Error("A workout session is already active");
    }

    const sessionId = randomUUID();
    const startedAt = new Date().toISOString();
    this.scheduler = new IntervalScheduler(request.intervals);
    this.sessionStartedAtMs = Date.now();
    this.pausedAtMs = null;
    this.totalPausedMs = 0;
    this.lastAppliedPowerWatts = null;
    this.lastAppliedResistancePercent = null;
    this.lastElapsedSec = 0;
    this.tickInFlight = false;
    this.expectedNextTickAtMs = Date.now() + 1000;
    this.rampBlockIndex = null;
    this.rampFromWatts = null;
    this.forceRampReset = false;
    this.lastEndReason = null;
    this.trainerDistanceBaselineMeters = null;
    this.fallbackDistanceMeters = 0;
    this.sessionDistanceMeters = 0;
    this.hasDistanceReading = false;
    this.positionOffsetSec = 0;
    this.pedalingSeenSinceRun = false;
    this.idleRunningSec = 0;
    this.pedalingPausedSec = 0;

    this.persistence.workoutSessions.create({
      id: sessionId,
      workoutId: request.workoutId ?? null,
      deviceId: request.deviceId,
      startedAt,
      status: "running",
      summaryJson: JSON.stringify({
        intervalsTotal: request.intervals.length,
        metadata: request.metadata ?? {}
      })
    });

    this.emitState({
      sessionId,
      workoutId: request.workoutId ?? null,
      deviceId: request.deviceId,
      lifecycle: "running",
      startedAt,
      pausedAt: null,
      endedAt: null,
      elapsedSec: 0,
      positionSec: 0,
      pauseReason: null,
      fitnessTest: null,
      currentIntervalIndex: 0,
      intervalsTotal: request.intervals.length,
      lastError: null,
      liveMetrics: null,
      intensityMultiplier: 1,
      rampDurationSec: this.resolveRampInSec()
    });
    this.persistEvent("session-started", { workoutId: request.workoutId ?? null });

    await this.safeStartOrResume();

    this.stopTicking();
    this.tickTimer = setInterval(() => {
      void this.tick();
    }, 1000);
    await this.tick();
    return sessionId;
  }

  async pause(sessionId: string, reason: WorkoutPauseReason = "manual"): Promise<void> {
    this.requireActiveSession(sessionId);
    if (this.state.lifecycle !== "running") {
      throw new Error("Session must be running to pause");
    }
    this.pausedAtMs = Date.now();
    this.expectedNextTickAtMs = null;
    // The tick timer keeps running through a pause so live tiles (HR, cadence, power)
    // stay current; the loop routes to tickPaused(), which holds the clock, cursor,
    // and targets. It's torn down for real in completeSession()/stop().
    this.persistence.workoutSessions.updateStatus({
      id: sessionId,
      status: "paused"
    });
    this.pedalingPausedSec = 0;
    this.persistEvent("session-paused", { elapsedSec: this.state.elapsedSec, reason });
    this.patchState({
      lifecycle: "paused",
      pausedAt: new Date().toISOString(),
      pauseReason: reason
    });
    await this.pauseErg();
  }

  async resume(sessionId: string): Promise<void> {
    this.requireActiveSession(sessionId);
    if (this.state.lifecycle !== "paused" || !this.pausedAtMs) {
      throw new Error("Session must be paused to resume");
    }
    this.totalPausedMs += Date.now() - this.pausedAtMs;
    this.pausedAtMs = null;
    this.persistence.workoutSessions.updateStatus({
      id: sessionId,
      status: "running"
    });
    this.persistEvent("session-resumed", { elapsedSec: this.state.elapsedSec });
    this.patchState({
      lifecycle: "running",
      pausedAt: null,
      pauseReason: null
    });
    this.pedalingSeenSinceRun = false;
    this.idleRunningSec = 0;
    this.forceRampReset = true;
    await this.safeStartOrResume();
    this.expectedNextTickAtMs = Date.now() + 1000;
    this.stopTicking();
    this.tickTimer = setInterval(() => {
      void this.tick();
    }, 1000);
    await this.tick();
  }

  /**
   * Jump the workout cursor to positionSec without touching the ride clock. Works
   * running or paused; while paused the target tiles preview the new block and the
   * jump takes effect on resume. Clamped to the workout, never past its last second
   * (seeking to the very end would complete the ride on the next tick).
   */
  seek(sessionId: string, positionSec: number): void {
    this.requireActiveSession(sessionId);
    if (this.state.lifecycle !== "running" && this.state.lifecycle !== "paused") {
      throw new Error("Session must be running or paused to seek");
    }
    if (!this.scheduler) {
      throw new Error("No workout loaded to seek within");
    }
    const totalSec = this.scheduler.getTotalDurationSec();
    const target = Math.min(Math.max(0, Math.round(positionSec)), Math.max(0, totalSec - 1));
    const minSeekPositionSec = this.state.fitnessTest?.minSeekPositionSec ?? null;
    if (minSeekPositionSec !== null && target < minSeekPositionSec) {
      throw new Error("You can't go back into the ramp during a fitness test.");
    }
    const cursor = this.scheduler.locate(target);
    if (!cursor) {
      throw new Error("Seek target is outside the workout");
    }
    const fromPositionSec = this.state.positionSec;
    this.positionOffsetSec = target - this.lastElapsedSec;
    // Re-enter the block smoother from whatever power was last applied, so the
    // trainer eases to the new target instead of stepping.
    this.rampBlockIndex = null;
    this.persistEvent("seek", { fromPositionSec, toPositionSec: target, elapsedSec: this.lastElapsedSec });

    const held = this.state.liveMetrics;
    const targets = this.scaledTargetsFor(cursor);
    this.patchState({
      positionSec: target,
      currentIntervalIndex: cursor.index,
      liveMetrics: held
        ? {
            ...held,
            positionSec: target,
            blockIndex: cursor.index,
            blockKind: cursor.interval.kind,
            targetPowerWatts: targets.targetPowerWatts,
            targetResistancePercent: targets.targetResistancePercent,
            targetCadenceRpm: cursor.interval.targetCadenceRpm ?? null
          }
        : held
    });
  }

  setIntensity(sessionId: string, multiplier: number): void {
    this.requireActiveSession(sessionId);
    if (this.state.lifecycle !== "running" && this.state.lifecycle !== "paused") {
      throw new Error("Session must be running or paused to adjust intensity");
    }
    if (this.state.fitnessTest) {
      throw new Error("Intensity is locked during a fitness test, since scaling the targets would skew the result.");
    }
    const clamped = Math.min(this.maxIntensityMultiplier, Math.max(this.minIntensityMultiplier, multiplier));
    this.persistEvent("intensity-changed", { intensityMultiplier: clamped });
    this.patchState({ intensityMultiplier: clamped });
  }

  private resolveRampInSec(): number {
    try {
      const seconds = this.getRampInSec();
      return Number.isFinite(seconds) ? Math.min(this.maxRampDurationSec, Math.max(0, Math.round(seconds))) : DEFAULT_RAMP_IN_SEC;
    } catch (error) {
      console.error("[ErgWorkoutEngine] reading ramp-in setting failed:", error);
      return DEFAULT_RAMP_IN_SEC;
    }
  }

  setRampDuration(sessionId: string, seconds: number): void {
    this.requireActiveSession(sessionId);
    if (this.state.lifecycle !== "running" && this.state.lifecycle !== "paused") {
      throw new Error("Session must be running or paused to adjust ramp duration");
    }
    const clamped = Math.min(this.maxRampDurationSec, Math.max(0, seconds));
    this.persistEvent("ramp-duration-changed", { rampDurationSec: clamped });
    this.patchState({ rampDurationSec: clamped });
  }

  async stop(sessionId: string): Promise<void> {
    this.requireActiveSession(sessionId);
    await this.completeSession("stopped", "manual-stop");
    await this.safeErgStop();
    this.scheduler = null;
  }

  finalizeSession(sessionId: string): WorkoutSessionSummary {
    this.requireActiveSession(sessionId);
    if (!this.terminalLifecycles.has(this.state.lifecycle)) {
      throw new Error("Session must have ended before it can be saved");
    }
    const averages = this.persistence.workoutSessionTelemetry.getAverages(sessionId);
    const avgPowerWatts = averages.avgPowerWatts !== null ? Math.round(averages.avgPowerWatts) : null;
    const avgCadenceRpm = averages.avgCadenceRpm !== null ? Math.round(averages.avgCadenceRpm) : null;
    const avgHeartRateBpm = averages.avgHeartRateBpm !== null ? Math.round(averages.avgHeartRateBpm) : null;
    const avgSpeedKmh = averages.avgSpeedKmh !== null ? Math.round(averages.avgSpeedKmh * 10) / 10 : null;
    // Each tick's actualDistanceMeters is already baselined-and-integrated live (see
    // updateDistance), so the max value recorded for the session is its total distance.
    const distanceMeters = averages.distanceMeters !== null ? Math.round(averages.distanceMeters) : null;

    this.persistence.workoutSessions.updateStatus({
      id: sessionId,
      status: "completed",
      summaryJson: JSON.stringify({
        endReason: this.lastEndReason ?? "unknown",
        elapsedSec: this.state.elapsedSec,
        positionSec: this.state.positionSec,
        currentIntervalIndex: this.state.currentIntervalIndex,
        avgPowerWatts,
        avgCadenceRpm,
        avgHeartRateBpm,
        // Persisted so historical reads (ride history / recap) don't have to re-scan
        // telemetry. Older completed rows predate these keys — readers fall back to a
        // telemetry MAX/AVG for those.
        avgSpeedKmh,
        distanceMeters,
        savedAt: new Date().toISOString()
      })
    });
    this.persistEvent("session-saved", { avgPowerWatts, avgCadenceRpm, avgHeartRateBpm });
    this.patchState({ lifecycle: "completed" });

    return {
      sessionId,
      durationSec: this.state.elapsedSec,
      avgPowerWatts,
      avgCadenceRpm,
      avgHeartRateBpm,
      avgSpeedKmh,
      distanceMeters
    };
  }

  getSessionTelemetrySeries(sessionId: string): Array<{
    elapsedSec: number;
    actualPowerWatts: number | null;
    actualCadenceRpm: number | null;
    actualHeartRateBpm: number | null;
    actualSpeedKmh: number | null;
  }> {
    this.requireActiveSession(sessionId);
    return this.persistence.workoutSessionTelemetry.getSeries(sessionId);
  }

  discardSession(sessionId: string): void {
    this.requireActiveSession(sessionId);
    if (!this.terminalLifecycles.has(this.state.lifecycle)) {
      throw new Error("Session must have ended before it can be discarded");
    }
    this.persistence.workoutSessions.deleteById(sessionId);
    this.lastEndReason = null;
    this.emitState(createIdleState());
  }

  /** Fitness-test coaching state, owned by FitnessTestController. Ignored once the session has ended or gone idle. */
  setFitnessTestState(sessionId: string, fitnessTest: FitnessTestLiveState | null): void {
    if (this.state.sessionId !== sessionId) {
      return;
    }
    this.patchState({ fitnessTest });
  }

  /** Append a session event on behalf of a collaborator (e.g. the fitness-test controller). */
  recordEvent(sessionId: string, eventType: string, payload: Record<string, unknown>): void {
    if (this.state.sessionId !== sessionId) {
      return;
    }
    this.persistEvent(eventType, payload);
  }

  getState(): WorkoutSessionState {
    return this.state;
  }

  subscribe(listener: (state: WorkoutSessionState) => void): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }
}
