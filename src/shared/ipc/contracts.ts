import { z } from "zod";
import {
  fswPrimaryZoneSchema,
  fswPhaseSchema,
  fswSurgeSchema,
  fswTextEventSchema,
  fswSegmentSchema,
  fswDocumentSchema
} from "@shared/fsw";

export const ipcChannels = {
  app: {
    ping: "app:ping"
  },
  ble: {
    startScan: "ble:start-scan",
    stopScan: "ble:stop-scan",
    listDevices: "ble:list-devices",
    connect: "ble:connect",
    disconnect: "ble:disconnect",
    getState: "ble:get-state",
    getCapabilities: "ble:get-capabilities",
    discoverFtms: "ble:discover-ftms",
    subscribeState: "ble:subscribe-state",
    unsubscribeState: "ble:unsubscribe-state",
    stateChangedEvent: "ble:state-changed",
    reconnect: "ble:reconnect",
    forget: "ble:forget",
    setAutoConnect: "ble:set-auto-connect"
  },
  workout: {
    startSession: "workout:start-session",
    pauseSession: "workout:pause-session",
    resumeSession: "workout:resume-session",
    stopSession: "workout:stop-session",
    saveSession: "workout:save-session",
    discardSession: "workout:discard-session",
    setIntensity: "workout:set-intensity",
    seek: "workout:seek",
    getSessionState: "workout:get-session-state",
    getSessionTelemetry: "workout:get-session-telemetry",
    listCompletedSessions: "workout:list-completed-sessions",
    getSessionRecap: "workout:get-session-recap",
    subscribeSession: "workout:subscribe-session",
    unsubscribeSession: "workout:unsubscribe-session",
    sessionStateChangedEvent: "workout:session-state-changed"
  },
  fitnessTest: {
    start: "fitness-test:start",
    endRamp: "fitness-test:end-ramp",
    keepGoing: "fitness-test:keep-going",
    getResult: "fitness-test:get-result",
    apply: "fitness-test:apply",
    list: "fitness-test:list"
  },
  workoutLibrary: {
    createWorkout: "workout-library:create-workout",
    updateWorkout: "workout-library:update-workout",
    deleteWorkout: "workout-library:delete-workout",
    listWorkouts: "workout-library:list-workouts",
    getWorkoutDetail: "workout-library:get-workout-detail",
    createInterval: "workout-library:create-interval",
    updateInterval: "workout-library:update-interval",
    reorderIntervals: "workout-library:reorder-intervals",
    deleteInterval: "workout-library:delete-interval",
    assignWorkoutToPlanDay: "workout-library:assign-workout-to-plan-day",
    unassignWorkoutFromPlanDay: "workout-library:unassign-workout-from-plan-day",
    listPlanWeeks: "workout-library:list-plan-weeks"
  },
  workoutBank: {
    list: "workout-bank:list",
    get: "workout-bank:get",
    compile: "workout-bank:compile",
    create: "workout-bank:create",
    update: "workout-bank:update",
    archive: "workout-bank:archive",
    startAdhoc: "workout-bank:start-adhoc"
  },
  eventPlan: {
    generate: "event-plan:generate",
    adapt: "event-plan:adapt",
    delete: "event-plan:delete",
    getCurrent: "event-plan:get-current",
    archive: "event-plan:archive",
    restore: "event-plan:restore",
    listArchived: "event-plan:list-archived",
    getSummary: "event-plan:get-summary",
    getReport: "event-plan:get-report"
  },
  dashboard: {
    getMetrics: "dashboard:get-metrics"
  },
  strava: {
    connect: "strava:connect",
    disconnect: "strava:disconnect",
    sync: "strava:sync",
    retry: "strava:retry",
    getStatus: "strava:get-status"
  },
  profile: {
    get: "profile:get",
    update: "profile:update",
    completeOnboarding: "profile:complete-onboarding"
  }
} as const;

export const bleLifecycleSchema = z.enum([
  "idle",
  "initializing",
  "powered_off",
  "scanning",
  "connecting",
  "connected",
  "disconnected",
  "disconnecting",
  "error"
]);

export const bleRoleSchema = z.enum(["power", "heart_rate", "cadence"]);
export const bleRoles: readonly z.infer<typeof bleRoleSchema>[] = ["power", "heart_rate", "cadence"] as const;

export const bleDeviceRolesSchema = z.array(bleRoleSchema);

export const bleDeviceSchema = z.object({
  id: z.string().min(1),
  name: z.string().optional(),
  rssi: z.number().int().optional(),
  localName: z.string().optional(),
  roles: bleDeviceRolesSchema.default([])
});

export const bleCapabilitiesSchema = z.object({
  canScan: z.boolean(),
  canConnect: z.boolean(),
  canDisconnect: z.boolean(),
  supportsFtmsDiscovery: z.boolean(),
  supportsHeartRateDiscovery: z.boolean(),
  supportsBackgroundReconnect: z.boolean(),
  knownLimitations: z.array(z.string())
});

export const bleConnectionLifecycleSchema = z.enum([
  "idle",
  "connecting",
  "connected",
  "disconnecting",
  "disconnected",
  "error"
]);

export const bleConnectionEntrySchema = z.object({
  lifecycle: bleConnectionLifecycleSchema,
  connectedDeviceId: z.string().nullable(),
  lastError: z.string().nullable()
});

// Only heart_rate and cadence live here; the "power" role's connection status stays
// on BleState's flat lifecycle/connectedDeviceId/lastError fields (see bleStateSchema
// below) because that lifecycle enum is already dual-purpose as the adapter's global
// status, and splitting that apart is out of scope for the role-model change.
export const bleConnectionsSchema = z.object({
  heart_rate: bleConnectionEntrySchema,
  cadence: bleConnectionEntrySchema
});

export const bleHeartRateSampleSchema = z.object({
  bpm: z.number().nullable(),
  timestamp: z.string()
});

export const bleFtmsCharacteristicSchema = z.object({
  key: z.enum(["ftmsControlPoint", "indoorBikeData", "fitnessMachineStatus", "supportedPowerRange"]),
  uuid: z.string(),
  discovered: z.boolean()
});

export const bleFtmsProfileSchema = z.object({
  deviceId: z.string().min(1),
  serviceUuid: z.string(),
  characteristics: z.array(bleFtmsCharacteristicSchema),
  ergControlAvailable: z.boolean(),
  discoveredAt: z.string()
});

export const bleLiveTelemetrySchema = z.object({
  powerWatts: z.number().nullable(),
  cadenceRpm: z.number().nullable(),
  speedKmh: z.number().nullable(),
  distanceMeters: z.number().nullable(),
  timestamp: z.string()
});

// The device last connected for a role, connected automatically at launch.
export const bleRememberedDeviceSchema = z.object({
  role: bleRoleSchema,
  deviceId: z.string(),
  name: z.string().nullable(),
  autoConnect: z.boolean()
});

// The launch-time search for remembered devices. `roles` are the ones still
// being looked for ("searching") or that didn't turn up ("not-found").
export const bleAutoConnectSchema = z.object({
  status: z.enum(["idle", "searching", "not-found"]),
  roles: z.array(bleRoleSchema)
});

export const bleStateSchema = z.object({
  // These four fields double as the "power" role's connection status (see
  // bleConnectionsSchema above for why power isn't folded into `connections`).
  lifecycle: bleLifecycleSchema,
  connectedDeviceId: z.string().nullable(),
  lastError: z.string().nullable(),
  ftmsProfile: bleFtmsProfileSchema.nullable(),
  scanning: z.boolean(),
  discoveredDevices: z.array(bleDeviceSchema),
  liveTelemetry: bleLiveTelemetrySchema.nullable(),
  connections: bleConnectionsSchema,
  heartRate: bleHeartRateSampleSchema.nullable(),
  remembered: z.array(bleRememberedDeviceSchema),
  autoConnect: bleAutoConnectSchema
});

export const bleScanRequestSchema = z.object({
  timeoutMs: z.number().int().min(1000).max(60000).default(10000)
});

export const bleConnectRequestSchema = z.object({
  deviceId: z.string().min(1),
  role: bleRoleSchema
});

export const bleDisconnectRequestSchema = z.object({
  deviceId: z.string().min(1).optional()
});

export const bleRoleRequestSchema = z.object({
  role: bleRoleSchema
});

export const bleSetAutoConnectRequestSchema = z.object({
  role: bleRoleSchema,
  enabled: z.boolean()
});

export const bleDeviceRequestSchema = z.object({
  deviceId: z.string().min(1)
});

export const workoutIntervalKindSchema = z.enum(["warmup", "work", "recovery", "cooldown"]);

export const workoutIntervalSchema = z.object({
  kind: workoutIntervalKindSchema,
  durationSec: z.number().int().min(1),
  targetPowerWatts: z.number().min(0).nullable(),
  targetResistancePercent: z.number().min(0).max(100).nullable(),
  // Ramp support: when non-null the interval linearly interpolates from
  // targetPowerWatts (start) to targetPowerWattsEnd over its duration. null/undefined
  // = flat block (unchanged behavior).
  targetPowerWattsEnd: z.number().min(0).nullable().optional(),
  // Display-only cadence target (no control-point write). null/undefined = none.
  targetCadenceRpm: z.number().min(0).nullable().optional(),
  // Rider instructions shown as a banner when the cursor reaches atSec (seconds
  // into this interval). Positional, so they follow seeks.
  cues: z
    .array(z.object({ atSec: z.number().int().min(0), message: z.string().min(1) }))
    .optional()
});

export const workoutBuilderIntervalSchema = workoutIntervalSchema.extend({
  id: z.string().min(1).optional()
});

// ---------------------------------------------------------------------------
// Workout Bank — .fsw (Full Send Workout) document format.
//
// Single source of truth: src/shared/fsw.ts. Re-exported here under the names the
// rest of the codebase already imports so IPC request/result schemas below and
// existing call sites keep working from one schema definition.
// ---------------------------------------------------------------------------

export const trainingZoneSchema = fswPrimaryZoneSchema;
export const trainingPhaseSchema = fswPhaseSchema;
export const fswSurgesSchema = fswSurgeSchema;
export { fswTextEventSchema, fswSegmentSchema, fswDocumentSchema };

export type {
  FswPrimaryZone as TrainingZone,
  FswPhase as TrainingPhase,
  FswSurge as FswSurges,
  FswIntervalStep as FswOnPatternStep,
  FswTextEvent,
  FswSegment,
  FswDocument
} from "@shared/fsw";

export const bankWorkoutSummarySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  primaryZone: trainingZoneSchema,
  discipline: z.string().min(1),
  tags: z.array(z.string()),
  phases: z.array(trainingPhaseSchema),
  durationSec: z.number().int().min(0),
  estIF: z.number().nullable(),
  estTSS: z.number().nullable(),
  source: z.string().min(1),
  archived: z.boolean()
});

export const bankWorkoutDetailSchema = bankWorkoutSummarySchema.extend({
  document: fswDocumentSchema
});

export const bankWorkoutFilterSchema = z.object({
  zone: trainingZoneSchema.optional(),
  phase: trainingPhaseSchema.optional(),
  discipline: z.string().min(1).optional(),
  tag: z.string().min(1).optional(),
  maxDurationMin: z.number().int().min(1).optional(),
  includeArchived: z.boolean().optional()
});

export const listBankWorkoutsRequestSchema = bankWorkoutFilterSchema;
export const getBankWorkoutRequestSchema = z.object({ id: z.string().min(1) });
export const createBankWorkoutRequestSchema = z.object({ document: fswDocumentSchema });
export const updateBankWorkoutRequestSchema = z.object({
  id: z.string().min(1),
  document: fswDocumentSchema
});
export const archiveBankWorkoutRequestSchema = z.object({ id: z.string().min(1) });
export const compileBankWorkoutRequestSchema = z.object({
  id: z.string().min(1),
  ftp: z.number().int().min(100).max(600)
});
export const compileBankWorkoutResultSchema = z.object({
  intervals: z.array(workoutIntervalSchema),
  durationSec: z.number().int().min(0),
  estIF: z.number().nullable(),
  estTSS: z.number().nullable()
});
export const startAdhocBankWorkoutRequestSchema = z.object({
  bankWorkoutId: z.string().min(1),
  deviceId: z.string().min(1),
  ftp: z.number().int().min(100).max(600),
  name: z.string().min(1).optional()
});
export const bankWorkoutSummariesSchema = z.array(bankWorkoutSummarySchema);
export const bankWorkoutIdResultSchema = z.object({ ok: z.literal(true), id: z.string().min(1) });

export type BankWorkoutSummary = z.infer<typeof bankWorkoutSummarySchema>;
export type BankWorkoutDetail = z.infer<typeof bankWorkoutDetailSchema>;
export type BankWorkoutFilter = z.infer<typeof bankWorkoutFilterSchema>;
export type ListBankWorkoutsRequest = z.infer<typeof listBankWorkoutsRequestSchema>;
export type GetBankWorkoutRequest = z.infer<typeof getBankWorkoutRequestSchema>;
export type CreateBankWorkoutRequest = z.infer<typeof createBankWorkoutRequestSchema>;
export type UpdateBankWorkoutRequest = z.infer<typeof updateBankWorkoutRequestSchema>;
export type ArchiveBankWorkoutRequest = z.infer<typeof archiveBankWorkoutRequestSchema>;
export type CompileBankWorkoutRequest = z.infer<typeof compileBankWorkoutRequestSchema>;
export type CompileBankWorkoutResult = z.infer<typeof compileBankWorkoutResultSchema>;
export type StartAdhocBankWorkoutRequest = z.infer<typeof startAdhocBankWorkoutRequestSchema>;
export type BankWorkoutIdResult = z.infer<typeof bankWorkoutIdResultSchema>;

export const startWorkoutSessionRequestSchema = z.object({
  workoutId: z.string().min(1).nullable().optional(),
  deviceId: z.string().min(1),
  intervals: z.array(workoutIntervalSchema).min(1),
  metadata: z.record(z.unknown()).optional()
});

export const workoutSessionControlRequestSchema = z.object({
  sessionId: z.string().min(1)
});

export const intensityMultiplierSchema = z.number().min(0.5).max(1.5);

export const workoutSessionSetIntensityRequestSchema = z.object({
  sessionId: z.string().min(1),
  intensityMultiplier: intensityMultiplierSchema
});

/** Seconds the trainer takes to ease from the previous target into a new block's. */
export const rampDurationSecSchema = z.number().int().min(0).max(60);

/** Ramp-in used until the rider picks their own on the Profile page. */
export const DEFAULT_RAMP_IN_SEC = 3;

export const workoutSessionSeekRequestSchema = z.object({
  sessionId: z.string().min(1),
  positionSec: z.number().int().min(0)
});

export const workoutPauseReasonSchema = z.enum(["manual", "auto"]);

export const fitnessTestVariantSchema = z.enum(["full", "quick"]);
export const fitnessTestPhaseSchema = z.enum(["warmup", "ramp", "recovery", "capped", "cooldown"]);

/** What the ride page needs to coach a fitness test; kept current by FitnessTestController. */
export const fitnessTestLiveStateSchema = z.object({
  /** May drop from "full" to "quick" mid-ride when there's no heart rate. */
  variant: fitnessTestVariantSchema,
  plannedVariant: fitnessTestVariantSchema,
  phase: fitnessTestPhaseSchema.nullable(),
  phases: z.array(
    z.object({ phase: fitnessTestPhaseSchema, startSec: z.number().int().min(0), endSec: z.number().int().min(0) })
  ),
  rampStepWatts: z.number(),
  rampStepSec: z.number().int().min(1),
  rampEnded: z.boolean(),
  rampEndReason: z.enum(["failure", "rider", "finished", "skipped"]).nullable(),
  /** Seconds until the ramp-complete jump to recovery; null when none is pending. */
  rampEndCountdownSec: z.number().int().min(0).nullable(),
  /** Best 60 s of ramp power so far. */
  liveMapWatts: z.number().nullable(),
  hrCapBpm: z.number().nullable(),
  downgradedReason: z.string().nullable(),
  cappedElapsedSec: z.number().int().min(0),
  /** Average power over the scored window (minute 5 onward). */
  cappedScoredAvgPowerWatts: z.number().nullable(),
  hrGuidance: z.enum(["push", "hold", "ease"]).nullable(),
  /** Starting power suggestion for the first minutes of the capped effort. */
  suggestedStartWatts: z.number().nullable(),
  /** Seeks may not go before this position (no replaying the ramp). */
  minSeekPositionSec: z.number().int().min(0).nullable()
});

export const startFitnessTestRequestSchema = z.object({
  deviceId: z.string().min(1),
  variant: fitnessTestVariantSchema
});

export const fitnessTestFlagSchema = z.object({
  code: z.string(),
  severity: z.enum(["blocking", "warning", "info"]),
  message: z.string()
});

/** Mirrors FitnessTestResult in @shared/fitnessTest. */
export const fitnessTestResultSchema = z.object({
  variant: fitnessTestVariantSchema,
  valid: z.boolean(),
  flags: z.array(fitnessTestFlagSchema),
  rampStepsCompleted: z.number().int().min(0),
  mapWatts: z.number().nullable(),
  ftpRampWatts: z.number().nullable(),
  ftpCappedWatts: z.number().nullable(),
  ftpWatts: z.number().nullable(),
  ftpSource: z.enum(["capped", "ramp"]).nullable(),
  thresholdHrBpm: z.number().nullable(),
  maxHrBpm: z.number().nullable(),
  hrCapBpm: z.number().nullable(),
  ftpWattsPerKg: z.number().nullable(),
  mapWattsPerKg: z.number().nullable(),
  vo2maxEst: z.number().nullable(),
  ftpToMapRatio: z.number().nullable(),
  riderProfile: z.enum(["anaerobic", "balanced", "aerobic"]).nullable(),
  powerZones: z.array(
    z.object({ key: z.string(), label: z.string(), minWatts: z.number(), maxWatts: z.number().nullable() })
  ),
  hrZones: z
    .array(z.object({ key: z.string(), label: z.string(), minBpm: z.number(), maxBpm: z.number().nullable() }))
    .nullable(),
  changes: z
    .object({
      mapWatts: z.number().nullable(),
      ftpWatts: z.number().nullable(),
      thresholdHrBpm: z.number().nullable()
    })
    .nullable(),
  insights: z.array(z.string())
});

export const fitnessTestRecordSchema = z.object({
  id: z.string().min(1),
  sessionId: z.string().min(1),
  takenAt: z.string(),
  appliedAt: z.string().nullable(),
  result: fitnessTestResultSchema
});

export const fitnessTestResultRequestSchema = z.object({ sessionId: z.string().min(1) });
export const listFitnessTestsRequestSchema = z.object({ limit: z.number().int().min(1).max(100).optional() });
export const fitnessTestRecordsSchema = z.array(fitnessTestRecordSchema);

export const applyFitnessTestRequestSchema = z.object({
  testId: z.string().min(1),
  apply: z.object({
    ftp: z.boolean(),
    map: z.boolean(),
    thresholdHr: z.boolean(),
    maxHr: z.boolean()
  })
});

export const startFitnessTestResultSchema = z.object({
  ok: z.literal(true),
  sessionId: z.string().min(1),
  name: z.string(),
  intervals: z.array(workoutIntervalSchema)
});

export const workoutSessionLifecycleSchema = z.enum([
  "idle",
  "running",
  "paused",
  "stopped",
  "completed",
  "degraded",
  "error"
]);

export const workoutLiveMetricsSchema = z.object({
  timestamp: z.string(),
  /** Ride clock: moving time, monotonic. Feeds duration, Strava and averages. */
  elapsedSec: z.number().int().min(0),
  /** Workout cursor: where in the planned workout the rider is. Moves with the
   *  clock while running and jumps when the rider seeks. */
  positionSec: z.number().int().min(0),
  blockIndex: z.number().int().min(0),
  blockKind: workoutIntervalKindSchema,
  targetPowerWatts: z.number().nullable(),
  targetResistancePercent: z.number().nullable(),
  targetCadenceRpm: z.number().nullable(),
  actualPowerWatts: z.number().nullable(),
  actualCadenceRpm: z.number().nullable(),
  actualHeartRateBpm: z.number().nullable(),
  actualSpeedKmh: z.number().nullable(),
  actualDistanceMeters: z.number().nullable()
});

export const workoutSessionStateSchema = z.object({
  sessionId: z.string().nullable(),
  workoutId: z.string().nullable(),
  deviceId: z.string().nullable(),
  lifecycle: workoutSessionLifecycleSchema,
  startedAt: z.string().nullable(),
  pausedAt: z.string().nullable(),
  endedAt: z.string().nullable(),
  elapsedSec: z.number().int().min(0),
  positionSec: z.number().int().min(0),
  /** Why the session is paused; null while not paused. Only an "auto" pause resumes on pedaling. */
  pauseReason: workoutPauseReasonSchema.nullable(),
  /** Present while the session is a fitness test. */
  fitnessTest: fitnessTestLiveStateSchema.nullable(),
  currentIntervalIndex: z.number().int().min(0).nullable(),
  intervalsTotal: z.number().int().min(0),
  lastError: z.string().nullable(),
  liveMetrics: workoutLiveMetricsSchema.nullable(),
  intensityMultiplier: intensityMultiplierSchema,
  rampDurationSec: rampDurationSecSchema
});

export const workoutSessionStartResultSchema = z.object({
  ok: z.literal(true),
  sessionId: z.string().min(1)
});

export const workoutSessionSummarySchema = z.object({
  sessionId: z.string().min(1),
  durationSec: z.number().int().min(0),
  avgPowerWatts: z.number().nullable(),
  avgCadenceRpm: z.number().nullable(),
  avgHeartRateBpm: z.number().nullable(),
  avgSpeedKmh: z.number().nullable(),
  distanceMeters: z.number().nullable()
});

export const workoutSessionTelemetrySamplesSchema = z.array(
  z.object({
    elapsedSec: z.number().int().min(0),
    actualPowerWatts: z.number().nullable(),
    actualCadenceRpm: z.number().nullable(),
    actualHeartRateBpm: z.number().nullable(),
    actualSpeedKmh: z.number().nullable()
  })
);

export const listCompletedSessionsRequestSchema = z.object({
  limit: z.number().int().min(1).max(50).default(10)
});

// One row in the Home "recent activity" list. Scalar stats come from the persisted
// workout_sessions.summary_json (see ErgWorkoutEngine.finalizeSession); plannedIntervals
// are the compiled workout blocks used to draw the card's timeline thumbnail (empty for
// ad-hoc / free rides that have no workout_id).
export const completedSessionSummarySchema = z.object({
  sessionId: z.string().min(1),
  workoutId: z.string().min(1).nullable(),
  workoutName: z.string().nullable(),
  startedAt: z.string(),
  durationSec: z.number().int().min(0),
  avgPowerWatts: z.number().nullable(),
  distanceMeters: z.number().nullable(),
  plannedIntervals: z.array(workoutIntervalSchema)
});
export const completedSessionSummariesSchema = z.array(completedSessionSummarySchema);

export const sessionRecapRequestSchema = z.object({
  sessionId: z.string().min(1)
});

export const sessionRecapSchema = z.object({
  summary: workoutSessionSummarySchema,
  plannedIntervals: z.array(workoutIntervalSchema),
  telemetry: workoutSessionTelemetrySamplesSchema
});

export const workoutSummarySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  source: z.string().min(1),
  durationSec: z.number().int().min(0),
  intensityFactor: z.number().nullable()
});

export const createWorkoutRequestSchema = z.object({
  name: z.string().min(1),
  source: z.string().min(1).default("manual-builder"),
  intensityFactor: z.number().nullable().optional(),
  intervals: z.array(workoutIntervalSchema).min(1)
});

export const updateWorkoutRequestSchema = z.object({
  workoutId: z.string().min(1),
  name: z.string().min(1),
  intensityFactor: z.number().nullable().optional()
});

export const deleteWorkoutRequestSchema = z.object({
  workoutId: z.string().min(1)
});

export const workoutDetailRequestSchema = z.object({
  workoutId: z.string().min(1)
});

export const workoutDetailSchema = z.object({
  workout: workoutSummarySchema,
  intervals: z.array(workoutBuilderIntervalSchema),
  // Parsed metadata_json of the compiled workout row. For bank-sourced workouts this
  // carries { bankWorkoutId, compiledAtFtp, primaryZone, description, tags, estTSS };
  // null for older/manually-authored workouts.
  metadata: z.record(z.unknown()).nullable()
});

export const createIntervalRequestSchema = z.object({
  workoutId: z.string().min(1),
  interval: workoutIntervalSchema,
  index: z.number().int().min(0).nullable().optional()
});

export const updateIntervalRequestSchema = z.object({
  intervalId: z.string().min(1),
  interval: workoutIntervalSchema
});

export const deleteIntervalRequestSchema = z.object({
  workoutId: z.string().min(1),
  intervalId: z.string().min(1)
});

export const reorderIntervalsRequestSchema = z.object({
  workoutId: z.string().min(1),
  orderedIntervalIds: z.array(z.string().min(1)).min(1)
});

export const assignWorkoutToPlanDayRequestSchema = z.object({
  planWeekId: z.string().min(1),
  dayIndex: z.number().int().min(0).max(6),
  workoutId: z.string().min(1)
});

export const unassignWorkoutFromPlanDayRequestSchema = z.object({
  planWeekId: z.string().min(1),
  dayIndex: z.number().int().min(0).max(6)
});

export const workoutIdResultSchema = z.object({
  ok: z.literal(true),
  workoutId: z.string().min(1)
});

export const intervalIdResultSchema = z.object({
  ok: z.literal(true),
  intervalId: z.string().min(1)
});

export const planWeekAssignmentSchema = z.object({
  dayIndex: z.number().int().min(0).max(6),
  workoutId: z.string().min(1),
  workoutName: z.string().min(1)
});

export const planWeekSummarySchema = z.object({
  id: z.string().min(1),
  planId: z.string().min(1),
  weekIndex: z.number().int(),
  startDate: z.string(),
  notes: z.string().nullable(),
  assignments: z.array(planWeekAssignmentSchema)
});

export const dayAvailabilitySchema = z.object({
  dayIndex: z.number().int().min(0).max(6),
  canTrain: z.boolean(),
  maxDurationMin: z.number().int().min(20).max(360).nullable().optional()
});
const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD");

export const planLengthWeeksSchema = z.number().int().min(4).max(24);
export const eventTypeSchema = z.enum([
  "road-race",
  "time-trial",
  "criterium",
  "gran-fondo",
  "xc-mtb",
  "marathon-mtb"
]);
export const adaptationSourceSchema = z.enum(["user", "ai", "system"]);
export const adaptationActionSchema = z.enum(["generated", "adapted"]);
export const loadTagSchema = z.enum(["build", "recovery", "taper"]);
export const sessionTypeSchema = z.enum([
  "endurance",
  "tempo",
  "threshold",
  "vo2",
  "recovery",
  "sweet-spot",
  "anaerobic",
  "neuromuscular"
]);

export const eventPlanDaySchema = z.object({
  dayIndex: z.number().int().min(0).max(6),
  workoutId: z.string().min(1).nullable(),
  workoutName: z.string().min(1).nullable(),
  sessionType: sessionTypeSchema.nullable(),
  durationMin: z.number().int().min(0),
  targetIF: z.number().min(0).max(1).nullable()
});

export const eventPlanWeekSchema = z.object({
  weekId: z.string().min(1),
  weekIndex: z.number().int().min(0),
  startDate: z.string(),
  loadTag: loadTagSchema,
  targetMinutes: z.number().int().min(0),
  targetIF: z.number().min(0).max(1),
  notes: z.string().nullable(),
  days: z.array(eventPlanDaySchema).length(7)
});

export const eventPlanInputSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  eventType: eventTypeSchema,
  eventDate: isoDateSchema,
  planLengthWeeks: planLengthWeeksSchema,
  currentFtp: z.number().int().min(100).max(600),
  weeklyAvailability: z.array(dayAvailabilitySchema).length(7)
});

export const generateEventPlanRequestSchema = eventPlanInputSchema.extend({
  reason: z.string().min(1).default("Initial event plan generation"),
  source: adaptationSourceSchema.default("user")
});

export const adaptEventPlanRequestSchema = z.object({
  planId: z.string().min(1),
  reason: z.string().min(1),
  source: adaptationSourceSchema.default("user"),
  adaptationPrompt: z.string().min(1).optional(),
  overrides: z
    .object({
      currentFtp: z.number().int().min(100).max(600).optional(),
      eventDate: isoDateSchema.optional(),
      weeklyAvailability: z.array(dayAvailabilitySchema).length(7).optional()
    })
    .optional()
});

export const deleteEventPlanRequestSchema = z.object({
  planId: z.string().min(1)
});

export const eventPlanVersionSchema = z.object({
  id: z.string().min(1),
  planId: z.string().min(1),
  versionNumber: z.number().int().min(1),
  source: adaptationSourceSchema,
  reason: z.string().min(1),
  createdAt: z.string(),
  isCurrent: z.boolean()
});

export const eventPlanAuditEntrySchema = z.object({
  id: z.string().min(1),
  planId: z.string().min(1),
  planVersionId: z.string().min(1).nullable(),
  action: adaptationActionSchema,
  source: adaptationSourceSchema,
  reason: z.string().min(1),
  metadata: z.record(z.unknown()),
  createdAt: z.string()
});

export const generateEventPlanResultSchema = z.object({
  ok: z.literal(true),
  planId: z.string().min(1),
  name: z.string().min(1),
  eventDate: isoDateSchema,
  versionId: z.string().min(1),
  versionNumber: z.number().int().min(1),
  weeks: z.array(eventPlanWeekSchema)
});

export const getCurrentEventPlanResultSchema = z
  .object({
    planId: z.string().min(1),
    name: z.string().min(1),
    eventType: eventTypeSchema,
    eventDate: isoDateSchema,
    // Carried so "Plan your next event" can prefill the wizard with the
    // rider's existing schedule.
    weeklyAvailability: z.array(dayAvailabilitySchema).length(7),
    weeks: z.array(eventPlanWeekSchema)
  })
  .nullable();

export const eventPlanIdRequestSchema = z.object({
  planId: z.string().min(1)
});

export const eventPlanStatusSchema = z.enum(["active", "archived"]);

// A finished (or archived) plan at a glance: what was planned between the
// plan's first week and its event date, and what was actually ridden then.
// Rides are matched by date, not by plan — sessions carry no plan link.
export const eventPlanSummarySchema = z.object({
  planId: z.string().min(1),
  name: z.string().min(1),
  status: eventPlanStatusSchema,
  archivedAt: z.string().nullable(),
  eventType: eventTypeSchema,
  eventDate: isoDateSchema,
  startDate: isoDateSchema,
  weekCount: z.number().int().min(0),
  plannedRides: z.number().int().min(0),
  completedRides: z.number().int().min(0),
  rideSeconds: z.number().int().min(0),
  startFtp: z.number().int()
});
export const eventPlanSummariesSchema = z.array(eventPlanSummarySchema);

// The read-only view of a finished plan: its headline numbers, a week-by-week
// look at planned vs ridden, and the rides themselves (newest first).
export const eventPlanReportSchema = z.object({
  summary: eventPlanSummarySchema,
  // FTP from the latest valid fitness test taken during the plan, if any.
  endFtp: z.number().int().nullable(),
  weeks: z.array(
    z.object({
      weekIndex: z.number().int().min(0),
      startDate: isoDateSchema,
      loadTag: loadTagSchema,
      plannedRides: z.number().int().min(0),
      completedRides: z.number().int().min(0),
      rideSeconds: z.number().int().min(0)
    })
  ),
  rides: completedSessionSummariesSchema
});

export const adaptEventPlanResultSchema = z.object({
  ok: z.literal(true),
  planId: z.string().min(1),
  name: z.string().min(1),
  eventDate: isoDateSchema,
  versionId: z.string().min(1),
  versionNumber: z.number().int().min(1),
  weeks: z.array(eventPlanWeekSchema),
  appliedStrategy: z.string().min(1)
});

export const dashboardMetricsRequestSchema = z.object({
  weeksBack: z.number().int().min(4).max(26).default(12)
});

export const ftpTrendPointSchema = z.object({
  capturedAt: z.string(),
  ftpWatts: z.number().nullable()
});

export const weeklyLoadPointSchema = z.object({
  weekStart: z.string(),
  plannedLoad: z.number(),
  actualLoad: z.number(),
  variance: z.number()
});

export const dashboardMetricsSchema = z.object({
  generatedAt: z.string(),
  ftpTrend: z.array(ftpTrendPointSchema),
  completedWorkoutsCount: z.number().int().min(0),
  planCompliancePercent: z.number().min(0).max(100).nullable(),
  weeklyLoad: z.array(weeklyLoadPointSchema),
  plannedVsActualLoadVariancePercent: z.number().nullable(),
  trendSummary: z.string().min(1)
});

export const stravaSyncStatusSchema = z.enum(["pending", "success", "failed"]);

export const stravaConnectRequestSchema = z.object({
  authorizationCode: z.string().min(1).optional(),
  state: z.string().min(1).optional()
});

export const stravaConnectResultSchema = z.object({
  ok: z.literal(true),
  connected: z.boolean(),
  requiresAuthorizationCode: z.boolean(),
  authorizationUrl: z.string().url().optional(),
  state: z.string().optional()
});

export const stravaDisconnectRequestSchema = z.object({});

export const stravaSyncRequestSchema = z.object({
  sessionId: z.string().min(1).optional(),
  limit: z.number().int().min(1).max(25).default(10)
});

export const stravaRetryRequestSchema = z.object({
  eventId: z.string().min(1)
});

export const stravaSyncEventSummarySchema = z.object({
  id: z.string().min(1),
  eventType: z.string().min(1),
  syncStatus: stravaSyncStatusSchema,
  stravaActivityId: z.string().nullable(),
  sessionId: z.string().nullable(),
  attemptedAt: z.string(),
  message: z.string().nullable()
});

export const stravaSyncResultSchema = z.object({
  ok: z.literal(true),
  processedCount: z.number().int().min(0),
  successCount: z.number().int().min(0),
  failedCount: z.number().int().min(0),
  events: z.array(stravaSyncEventSummarySchema)
});

export const stravaStatusSchema = z.object({
  connected: z.boolean(),
  hasConfig: z.boolean(),
  athleteId: z.number().int().nullable(),
  tokenExpiresAt: z.string().nullable(),
  counts: z.object({
    pending: z.number().int().min(0),
    success: z.number().int().min(0),
    failed: z.number().int().min(0)
  }),
  recentEvents: z.array(stravaSyncEventSummarySchema)
});

export const okResultSchema = z.object({
  ok: z.literal(true)
});

// Singleton profile row — mirrors the FTP/weight bounds already used
// elsewhere (compileBankWorkoutRequestSchema, eventPlanInputSchema) so a
// value valid here is valid everywhere else it gets read.
export const userProfileSchema = z.object({
  name: z.string().nullable(),
  email: z.string().nullable(),
  ftpWatts: z.number().int().min(100).max(600).nullable(),
  weightKg: z.number().min(20).max(300).nullable(),
  /** Maximal aerobic power (best 1-min power in a ramp test). */
  mapWatts: z.number().int().min(100).max(1000).nullable(),
  /** Threshold heart rate (cTHR) from a fitness test, drives HR zones. */
  thresholdHrBpm: z.number().int().min(80).max(220).nullable(),
  maxHrBpm: z.number().int().min(100).max(230).nullable(),
  /** Ramp-in applied at the start of every ride; defaults to 3 s when unset. */
  rampInSec: rampDurationSecSchema,
  onboardingCompletedAt: z.string().nullable()
});

// Every field optional/nullable: onboarding and ProfilePage both submit
// whatever subset of fields that step collected, and an omitted field must
// leave the stored value alone (see ProfileRepository.upsert).
export const updateProfileRequestSchema = z.object({
  name: z.string().trim().min(1).max(120).nullable().optional(),
  email: z.string().trim().min(1).max(160).nullable().optional(),
  ftpWatts: z.number().int().min(100).max(600).nullable().optional(),
  weightKg: z.number().min(20).max(300).nullable().optional(),
  mapWatts: z.number().int().min(100).max(1000).nullable().optional(),
  thresholdHrBpm: z.number().int().min(80).max(220).nullable().optional(),
  maxHrBpm: z.number().int().min(100).max(230).nullable().optional(),
  /** null resets to the default. */
  rampInSec: rampDurationSecSchema.nullable().optional()
});

export const completeOnboardingRequestSchema = z.object({});

export const applyFitnessTestResultSchema = z.object({
  profile: userProfileSchema,
  record: fitnessTestRecordSchema
});
export type ApplyFitnessTestResult = z.infer<typeof applyFitnessTestResultSchema>;

export const bleDeviceListResultSchema = z.array(bleDeviceSchema);
export const workoutSummariesSchema = z.array(workoutSummarySchema);
export const planWeekSummariesSchema = z.array(planWeekSummarySchema);
export const dashboardMetricsResultSchema = dashboardMetricsSchema;
export const stravaSyncEventsSchema = z.array(stravaSyncEventSummarySchema);

export const pingResultSchema = z.object({
  app: z.literal("full-send"),
  ts: z.string()
});

export type BleLifecycle = z.infer<typeof bleLifecycleSchema>;
export type BleRole = z.infer<typeof bleRoleSchema>;
export type BleDevice = z.infer<typeof bleDeviceSchema>;
export type BleCapabilities = z.infer<typeof bleCapabilitiesSchema>;
export type BleConnectionLifecycle = z.infer<typeof bleConnectionLifecycleSchema>;
export type BleConnectionEntry = z.infer<typeof bleConnectionEntrySchema>;
export type BleConnections = z.infer<typeof bleConnectionsSchema>;
export type BleHeartRateSample = z.infer<typeof bleHeartRateSampleSchema>;
export type BleFtmsCharacteristic = z.infer<typeof bleFtmsCharacteristicSchema>;
export type BleFtmsProfile = z.infer<typeof bleFtmsProfileSchema>;
export type BleLiveTelemetry = z.infer<typeof bleLiveTelemetrySchema>;
export type BleState = z.infer<typeof bleStateSchema>;
export type BleRememberedDevice = z.infer<typeof bleRememberedDeviceSchema>;
export type BleAutoConnect = z.infer<typeof bleAutoConnectSchema>;
export type BleRoleRequest = z.infer<typeof bleRoleRequestSchema>;
export type BleSetAutoConnectRequest = z.infer<typeof bleSetAutoConnectRequestSchema>;
export type BleScanRequest = z.infer<typeof bleScanRequestSchema>;
export type BleConnectRequest = z.infer<typeof bleConnectRequestSchema>;
export type BleDisconnectRequest = z.infer<typeof bleDisconnectRequestSchema>;
export type BleDeviceRequest = z.infer<typeof bleDeviceRequestSchema>;
export type BleDeviceListResult = z.infer<typeof bleDeviceListResultSchema>;
export type WorkoutIntervalKind = z.infer<typeof workoutIntervalKindSchema>;
export type WorkoutInterval = z.infer<typeof workoutIntervalSchema>;
export type WorkoutBuilderInterval = z.infer<typeof workoutBuilderIntervalSchema>;
export type StartWorkoutSessionRequest = z.infer<typeof startWorkoutSessionRequestSchema>;
export type WorkoutSessionControlRequest = z.infer<typeof workoutSessionControlRequestSchema>;
export type IntensityMultiplier = z.infer<typeof intensityMultiplierSchema>;
export type WorkoutSessionSetIntensityRequest = z.infer<typeof workoutSessionSetIntensityRequestSchema>;
export type RampDurationSec = z.infer<typeof rampDurationSecSchema>;
export type WorkoutSessionSeekRequest = z.infer<typeof workoutSessionSeekRequestSchema>;
export type WorkoutPauseReason = z.infer<typeof workoutPauseReasonSchema>;
export type FitnessTestLiveState = z.infer<typeof fitnessTestLiveStateSchema>;
export type StartFitnessTestRequest = z.infer<typeof startFitnessTestRequestSchema>;
export type StartFitnessTestResult = z.infer<typeof startFitnessTestResultSchema>;
export type FitnessTestRecord = z.infer<typeof fitnessTestRecordSchema>;
export type FitnessTestResultRequest = z.infer<typeof fitnessTestResultRequestSchema>;
export type ListFitnessTestsRequest = z.infer<typeof listFitnessTestsRequestSchema>;
export type ApplyFitnessTestRequest = z.infer<typeof applyFitnessTestRequestSchema>;
export type WorkoutSessionLifecycle = z.infer<typeof workoutSessionLifecycleSchema>;
export type WorkoutLiveMetrics = z.infer<typeof workoutLiveMetricsSchema>;
export type WorkoutSessionState = z.infer<typeof workoutSessionStateSchema>;
export type WorkoutSessionStartResult = z.infer<typeof workoutSessionStartResultSchema>;
export type WorkoutSessionSummary = z.infer<typeof workoutSessionSummarySchema>;
export type WorkoutSessionTelemetrySamples = z.infer<typeof workoutSessionTelemetrySamplesSchema>;
export type ListCompletedSessionsRequest = z.infer<typeof listCompletedSessionsRequestSchema>;
export type CompletedSessionSummary = z.infer<typeof completedSessionSummarySchema>;
export type SessionRecapRequest = z.infer<typeof sessionRecapRequestSchema>;
export type SessionRecap = z.infer<typeof sessionRecapSchema>;
export type WorkoutSummary = z.infer<typeof workoutSummarySchema>;
export type CreateWorkoutRequest = z.infer<typeof createWorkoutRequestSchema>;
export type UpdateWorkoutRequest = z.infer<typeof updateWorkoutRequestSchema>;
export type DeleteWorkoutRequest = z.infer<typeof deleteWorkoutRequestSchema>;
export type WorkoutDetailRequest = z.infer<typeof workoutDetailRequestSchema>;
export type WorkoutDetail = z.infer<typeof workoutDetailSchema>;
export type CreateIntervalRequest = z.infer<typeof createIntervalRequestSchema>;
export type UpdateIntervalRequest = z.infer<typeof updateIntervalRequestSchema>;
export type DeleteIntervalRequest = z.infer<typeof deleteIntervalRequestSchema>;
export type ReorderIntervalsRequest = z.infer<typeof reorderIntervalsRequestSchema>;
export type AssignWorkoutToPlanDayRequest = z.infer<typeof assignWorkoutToPlanDayRequestSchema>;
export type UnassignWorkoutFromPlanDayRequest = z.infer<typeof unassignWorkoutFromPlanDayRequestSchema>;
export type WorkoutIdResult = z.infer<typeof workoutIdResultSchema>;
export type IntervalIdResult = z.infer<typeof intervalIdResultSchema>;
export type PlanWeekSummary = z.infer<typeof planWeekSummarySchema>;
export type DayAvailability = z.infer<typeof dayAvailabilitySchema>;
export type PlanLengthWeeks = z.infer<typeof planLengthWeeksSchema>;
export type EventType = z.infer<typeof eventTypeSchema>;
export type AdaptationSource = z.infer<typeof adaptationSourceSchema>;
export type AdaptationAction = z.infer<typeof adaptationActionSchema>;
export type LoadTag = z.infer<typeof loadTagSchema>;
export type SessionType = z.infer<typeof sessionTypeSchema>;
export type EventPlanDay = z.infer<typeof eventPlanDaySchema>;
export type EventPlanWeek = z.infer<typeof eventPlanWeekSchema>;
export type EventPlanInput = z.infer<typeof eventPlanInputSchema>;
export type GenerateEventPlanRequest = z.infer<typeof generateEventPlanRequestSchema>;
export type AdaptEventPlanRequest = z.infer<typeof adaptEventPlanRequestSchema>;
export type DeleteEventPlanRequest = z.infer<typeof deleteEventPlanRequestSchema>;
export type EventPlanVersion = z.infer<typeof eventPlanVersionSchema>;
export type EventPlanAuditEntry = z.infer<typeof eventPlanAuditEntrySchema>;
export type EventPlanIdRequest = z.infer<typeof eventPlanIdRequestSchema>;
export type EventPlanSummary = z.infer<typeof eventPlanSummarySchema>;
export type EventPlanReport = z.infer<typeof eventPlanReportSchema>;
export type GenerateEventPlanResult = z.infer<typeof generateEventPlanResultSchema>;
export type AdaptEventPlanResult = z.infer<typeof adaptEventPlanResultSchema>;
export type GetCurrentEventPlanResult = z.infer<typeof getCurrentEventPlanResultSchema>;
export type DashboardMetricsRequest = z.infer<typeof dashboardMetricsRequestSchema>;
export type FtpTrendPoint = z.infer<typeof ftpTrendPointSchema>;
export type WeeklyLoadPoint = z.infer<typeof weeklyLoadPointSchema>;
export type DashboardMetrics = z.infer<typeof dashboardMetricsSchema>;
export type StravaSyncStatus = z.infer<typeof stravaSyncStatusSchema>;
export type StravaConnectRequest = z.infer<typeof stravaConnectRequestSchema>;
export type StravaConnectResult = z.infer<typeof stravaConnectResultSchema>;
export type StravaDisconnectRequest = z.infer<typeof stravaDisconnectRequestSchema>;
export type StravaSyncRequest = z.infer<typeof stravaSyncRequestSchema>;
export type StravaRetryRequest = z.infer<typeof stravaRetryRequestSchema>;
export type StravaSyncEventSummary = z.infer<typeof stravaSyncEventSummarySchema>;
export type StravaSyncResult = z.infer<typeof stravaSyncResultSchema>;
export type StravaStatus = z.infer<typeof stravaStatusSchema>;
export type OkResult = z.infer<typeof okResultSchema>;
export type PingResult = z.infer<typeof pingResultSchema>;
export type UserProfile = z.infer<typeof userProfileSchema>;
export type UpdateProfileRequest = z.infer<typeof updateProfileRequestSchema>;
export type CompleteOnboardingRequest = z.infer<typeof completeOnboardingRequestSchema>;
