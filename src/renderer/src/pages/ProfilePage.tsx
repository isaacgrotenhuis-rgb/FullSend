import type { ReactElement } from "react";
import { Gauge } from "lucide-react";
import {
  DEFAULT_RAMP_IN_SEC,
  type FitnessTestRecord,
  type StravaStatus,
  type StravaSyncEventSummary,
  type UserProfile
} from "@shared/ipc/contracts";
import { hrZonesFor, powerZonesFor } from "@shared/fitnessTest";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { formatWeight, fromKg, type WeightUnit } from "../weightUnit";

export type StravaSectionProps = {
  stravaStatus: StravaStatus | null;
  stravaAuthCode: string;
  setStravaAuthCode: (value: string) => void;
  stravaAuthState: string;
  setStravaAuthState: (value: string) => void;
  stravaAuthUrl: string;
  refreshStravaStatus: () => Promise<void>;
  startStravaConnect: () => Promise<void>;
  completeStravaConnect: () => Promise<void>;
  disconnectStrava: () => Promise<void>;
  syncStrava: () => Promise<void>;
  retryStrava: (event: StravaSyncEventSummary) => Promise<void>;
};

export type ProfileSectionProps = {
  profile: UserProfile | null;
  editing: boolean;
  saving: boolean;
  error: string | null;
  nameDraft: string;
  setNameDraft: (value: string) => void;
  emailDraft: string;
  setEmailDraft: (value: string) => void;
  weightDraft: string;
  setWeightDraft: (value: string) => void;
  weightUnit: WeightUnit;
  setWeightUnit: (unit: WeightUnit) => void;
  ftpDraft: string;
  setFtpDraft: (value: string) => void;
  mapDraft: string;
  setMapDraft: (value: string) => void;
  thresholdHrDraft: string;
  setThresholdHrDraft: (value: string) => void;
  maxHrDraft: string;
  setMaxHrDraft: (value: string) => void;
  rampInDraft: string;
  setRampInDraft: (value: string) => void;
  startEdit: () => void;
  cancelEdit: () => void;
  save: () => Promise<void>;
};

export type FitnessSectionProps = {
  /** Newest first. */
  tests: FitnessTestRecord[];
  onTakeTest: () => void;
};

type Props = {
  currentFtp: number;
  profile: ProfileSectionProps;
  strava: StravaSectionProps;
  /** Fitness-test history and entry point; the section is hidden when omitted. */
  fitness?: FitnessSectionProps;
};

const formatTestDate = (iso: string): string =>
  new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

/** Legacy `.card-meta`: small flex row of muted 11px text. */
const cardMetaClass = "flex items-center gap-1.5 text-[11px] text-[color-mix(in_srgb,var(--color-text)_50%,transparent)]";

/** Legacy `.card-title`. */
const cardTitleClass = "text-[17px] font-extrabold leading-[1.2]";

/** Legacy `.field > label`: small muted label above a form control. */
const fieldLabelClass = "text-[12px] font-normal text-[color-mix(in_srgb,var(--color-text)_70%,transparent)]";

/** Legacy `.input`. */
const inputClass = "border-[color:var(--color-divider)] bg-[var(--color-surface)] px-2.5 py-1.5 text-sm caret-primary";

/** Legacy `.tag`, minus its color variant (applied per call site below). */
const tagClass = "rounded-sm border-transparent px-2.5 py-[3px] text-[11px] font-normal tracking-[0.02em]";

/** Legacy `.card`, flattened: no border/shadow, muted surface, small gap/padding. */
const cardClass = "gap-2 rounded-md border-0 bg-muted p-3 shadow-none";

/** The "Personal stats" grid draws hairline seams from a divider-colored
    background peeking through a 2px gap between opaque cells. Rounding each
    cell (the theme default) would leave visible notches at every seam where
    two rounded corners meet, so this shared cell class — reused by all three
    cells below, not repeated as three separate one-off overrides — keeps
    them square instead. */
const seamCellClass = "gap-2 rounded-none border-0 bg-muted p-3 shadow-none";

const zoneHeadClass =
  "h-auto p-2 text-[11px] font-normal uppercase tracking-[0.08em] text-[color-mix(in_srgb,var(--color-text)_60%,transparent)]";
const zoneCellClass = "p-2";
const zoneMutedCellClass = "text-[color-mix(in_srgb,var(--color-text)_55%,transparent)]";
const zoneRowClass = "border-[color:var(--color-divider)]";

// Pulled out of ProfilePage so OnboardingFlow's "Connect Strava" step can
// render the exact same card (locked plan §3: "reusing ProfilePage's Strava
// block verbatim") instead of a second hand-copied version that could drift.
export const StravaCard = ({
  strava,
  className
}: {
  strava: StravaSectionProps;
  className?: string;
}): ReactElement => {
  const stravaConnected = strava.stravaStatus?.connected ?? false;

  return (
    // Deliberate visual change carried over from PR 1: no square-corner
    // override here, so this picks up the hybrid theme's rounded-md like
    // every other surface.
    <Card className={cn(cardClass, className)}>
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className={cardTitleClass}>Strava</div>
          <div className={cn(cardMetaClass, "mt-1")}>
            <Badge
              className={cn(
                tagClass,
                stravaConnected
                  ? "bg-[var(--color-accent-100)] text-[var(--color-accent-800)]"
                  : "bg-[var(--color-neutral-100)] text-[var(--color-neutral-800)]"
              )}
            >
              {stravaConnected ? "Connected" : "Not connected"}
            </Badge>
            {stravaConnected && strava.stravaStatus?.athleteId ? <span>Athlete {strava.stravaStatus.athleteId}</span> : null}
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" className="h-auto px-2.5 py-1 text-xs" onClick={() => void strava.refreshStravaStatus()}>
            Refresh
          </Button>
          {stravaConnected ? (
            <Button variant="outline" className="h-auto px-2.5 py-1 text-xs" onClick={() => void strava.disconnectStrava()}>
              Disconnect
            </Button>
          ) : (
            <Button className="h-auto px-2.5 py-1 text-xs" onClick={() => void strava.startStravaConnect()}>
              Connect
            </Button>
          )}
          {stravaConnected ? (
            <Button className="h-auto px-2.5 py-1 text-xs" onClick={() => void strava.syncStrava()}>
              Sync now
            </Button>
          ) : null}
        </div>
      </div>

      {!stravaConnected && strava.stravaAuthUrl ? (
        <>
          <Separator className="my-3 h-[2px] bg-[var(--color-divider)]" />
          <p className={cn(cardMetaClass, "mb-2")}>
            Authorize in the browser, then paste the returned code below.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-1 flex-col gap-[5px]">
              <Label htmlFor="strava-auth-code" className={fieldLabelClass}>
                Authorization code
              </Label>
              <Input
                id="strava-auth-code"
                className={inputClass}
                value={strava.stravaAuthCode}
                onChange={(event) => strava.setStravaAuthCode(event.target.value)}
              />
            </div>
            <Button variant="outline" onClick={() => void strava.completeStravaConnect()}>
              Complete connect
            </Button>
          </div>
        </>
      ) : null}

      {stravaConnected ? (
        <>
          <Separator className="my-3 h-[2px] bg-[var(--color-divider)]" />
          <div className="flex items-center gap-2.5">
            <Checkbox id="strava-auto-publish" checked={false} disabled />
            <Label htmlFor="strava-auto-publish" className="text-[13px] font-normal">
              Publish completed workouts to Strava automatically
            </Label>
          </div>
        </>
      ) : null}

      {strava.stravaStatus && strava.stravaStatus.recentEvents.length > 0 ? (
        <>
          <Separator className="my-3 h-[2px] bg-[var(--color-divider)]" />
          <div className="flex flex-col gap-1">
            {strava.stravaStatus.recentEvents.map((event) => (
              <div key={event.id} className="flex items-center justify-between text-xs">
                <span>
                  <Badge
                    className={cn(
                      tagClass,
                      "mr-1.5",
                      event.syncStatus === "failed"
                        ? "border border-[color:var(--color-accent)] bg-transparent text-primary"
                        : "bg-[var(--color-neutral-100)] text-[var(--color-neutral-800)]"
                    )}
                  >
                    {event.syncStatus}
                  </Badge>
                  {event.eventType} · {event.message ?? "No message"}
                </span>
                {event.syncStatus === "failed" ? (
                  <Button
                    variant="ghost"
                    className="h-auto px-1.5 py-0.5 text-[11px]"
                    onClick={() => void strava.retryStrava(event)}
                  >
                    Retry
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
        </>
      ) : null}
    </Card>
  );
};

/** One numeric profile field: read-only shows the stored value, editing shows the draft. */
const NumberField = ({
  id,
  label,
  editing,
  draft,
  setDraft,
  stored,
  min,
  max
}: {
  id: string;
  label: string;
  editing: boolean;
  draft: string;
  setDraft: (value: string) => void;
  stored: number | null | undefined;
  min?: number;
  max?: number;
}): ReactElement => (
  <div className="flex flex-col gap-[5px]">
    <Label htmlFor={id} className={fieldLabelClass}>
      {label}
    </Label>
    <Input
      id={id}
      type="number"
      min={min}
      max={max}
      value={editing ? draft : (stored?.toString() ?? "")}
      onChange={(event) => setDraft(event.target.value)}
      disabled={!editing}
      placeholder="Not yet set"
      className={inputClass}
    />
  </div>
);

export const ProfilePage = ({ currentFtp, profile, strava, fitness }: Props): ReactElement => {
  const stravaConnected = strava.stravaStatus?.connected ?? false;
  const { editing } = profile;
  const weightKg = profile.profile?.weightKg ?? null;
  const powerToWeight = weightKg != null && weightKg > 0 ? currentFtp / weightKg : null;
  const thresholdHr = profile.profile?.thresholdHrBpm ?? null;
  const powerZones = powerZonesFor(currentFtp);
  const hrZones = thresholdHr !== null ? hrZonesFor(thresholdHr) : null;
  const latestTest = fitness?.tests.find((test) => test.result.valid) ?? null;

  return (
    <main className="mx-auto max-w-[960px] p-6">
      <div className="mb-6 flex items-end justify-between gap-4">
        <h1 className="m-0">Profile</h1>
        {editing ? (
          <div className="flex gap-2">
            <Button variant="outline" onClick={profile.cancelEdit} disabled={profile.saving}>
              Cancel
            </Button>
            <Button onClick={() => void profile.save()} disabled={profile.saving}>
              {profile.saving ? "Saving…" : "Save"}
            </Button>
          </div>
        ) : (
          <Button onClick={profile.startEdit}>Edit</Button>
        )}
      </div>

      <h2>Account details</h2>
      <Separator className="my-4 h-[2px] bg-[var(--color-divider)]" />
      {profile.error ? <p className="mb-3 text-sm text-destructive">{profile.error}</p> : null}
      <div className="mb-8 grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-[5px]">
          <Label htmlFor="profile-name" className={fieldLabelClass}>
            Name
          </Label>
          <Input
            id="profile-name"
            value={editing ? profile.nameDraft : (profile.profile?.name ?? "")}
            onChange={(event) => profile.setNameDraft(event.target.value)}
            disabled={!editing}
            placeholder="Not yet set"
            className={inputClass}
          />
        </div>
        <div className="flex flex-col gap-[5px]">
          <Label htmlFor="profile-email" className={fieldLabelClass}>
            Email
          </Label>
          <Input
            id="profile-email"
            value={editing ? profile.emailDraft : (profile.profile?.email ?? "")}
            onChange={(event) => profile.setEmailDraft(event.target.value)}
            disabled={!editing}
            placeholder="Not yet set"
            className={inputClass}
          />
        </div>
        <div className="flex flex-col gap-[5px]">
          <Label htmlFor="profile-ftp" className={fieldLabelClass}>
            FTP (watts)
          </Label>
          <Input
            id="profile-ftp"
            type="number"
            value={editing ? profile.ftpDraft : (profile.profile?.ftpWatts?.toString() ?? "")}
            onChange={(event) => profile.setFtpDraft(event.target.value)}
            disabled={!editing}
            placeholder="Not yet set"
            className={inputClass}
          />
        </div>
        <div className="flex flex-col gap-[5px]">
          <div className="flex items-center justify-between gap-1">
            <Label htmlFor="profile-weight" className={fieldLabelClass}>
              Weight
            </Label>
            <ToggleGroup
              type="single"
              size="sm"
              value={profile.weightUnit}
              onValueChange={(value) => {
                if (value) profile.setWeightUnit(value as WeightUnit);
              }}
              aria-label="Weight unit"
            >
              <ToggleGroupItem value="lb">LB</ToggleGroupItem>
              <ToggleGroupItem value="kg">KG</ToggleGroupItem>
            </ToggleGroup>
          </div>
          <Input
            id="profile-weight"
            type="number"
            value={
              editing
                ? profile.weightDraft
                : profile.profile?.weightKg != null
                  ? fromKg(profile.profile.weightKg, profile.weightUnit).toFixed(1)
                  : ""
            }
            onChange={(event) => profile.setWeightDraft(event.target.value)}
            disabled={!editing}
            placeholder="Not yet set"
            className={inputClass}
          />
        </div>
        <NumberField
          id="profile-map"
          label="MAP (watts)"
          editing={editing}
          draft={profile.mapDraft}
          setDraft={profile.setMapDraft}
          stored={profile.profile?.mapWatts}
        />
        <NumberField
          id="profile-threshold-hr"
          label="Threshold heart rate (bpm)"
          editing={editing}
          draft={profile.thresholdHrDraft}
          setDraft={profile.setThresholdHrDraft}
          stored={profile.profile?.thresholdHrBpm}
        />
        <NumberField
          id="profile-max-hr"
          label="Max heart rate (bpm)"
          editing={editing}
          draft={profile.maxHrDraft}
          setDraft={profile.setMaxHrDraft}
          stored={profile.profile?.maxHrBpm}
        />
        <div className="flex flex-col gap-[5px]">
          <Label htmlFor="profile-goal-event" className={fieldLabelClass}>
            Goal event
          </Label>
          <Input id="profile-goal-event" value="" disabled placeholder="Not yet available" className={inputClass} />
        </div>
      </div>

      <h2>Ride settings</h2>
      <Separator className="my-4 h-[2px] bg-[var(--color-divider)]" />
      <div className="mb-8 grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-[5px]">
          <NumberField
            id="profile-ramp-in"
            label="Ramp-in (seconds)"
            editing={editing}
            draft={profile.rampInDraft}
            setDraft={profile.setRampInDraft}
            stored={profile.profile?.rampInSec ?? DEFAULT_RAMP_IN_SEC}
            min={0}
            max={60}
          />
          <p className="m-0 text-[11px] text-[color-mix(in_srgb,var(--color-text)_55%,transparent)]">
            How long the trainer takes to ease into each new block's target. 0 switches it to an instant change.
          </p>
        </div>
      </div>

      {/* Connected services (Strava) disabled for now — not functional yet
          (no registered OAuth app, and uploads only ever created a bare
          manual activity with no real ride data; see StravaService.ts and
          docs/onboarding-plan.md). Re-enable by restoring this block.

      <h2>Connected services</h2>
      <Separator className="my-4 h-[2px] bg-[var(--color-divider)]" />
      <StravaCard strava={strava} className="mb-8" />

      */}

      <h2>Personal stats</h2>
      <Separator className="my-4 h-[2px] bg-[var(--color-divider)]" />
      <div className="mb-8 grid grid-cols-3 gap-0.5 bg-[var(--color-divider)]">
        <Card className={seamCellClass}>
          <div className="text-[10px] tracking-[0.1em] uppercase text-primary">Current FTP</div>
          <div className={cn(cardTitleClass, "text-[28px]")}>{currentFtp} W</div>
        </Card>
        <Card className={seamCellClass}>
          <div className="text-[10px] tracking-[0.1em] uppercase text-primary">Weight</div>
          <div className={cn(cardTitleClass, "text-[28px]", weightKg == null && "opacity-40")}>
            {formatWeight(weightKg, profile.weightUnit)}
          </div>
        </Card>
        <Card className={seamCellClass}>
          <div className="text-[10px] tracking-[0.1em] uppercase text-primary">Power-to-weight</div>
          <div className={cn(cardTitleClass, "text-[28px]", powerToWeight == null && "opacity-40")}>
            {powerToWeight != null ? `${powerToWeight.toFixed(2)} W/kg` : "—"}
          </div>
        </Card>
      </div>

      {fitness ? (
        <>
          <div className="flex items-end justify-between gap-4">
            <h2 className="m-0">Fitness tests</h2>
            <Button variant="outline" onClick={fitness.onTakeTest}>
              <Gauge />
              Take a fitness test
            </Button>
          </div>
          <Separator className="my-4 h-[2px] bg-[var(--color-divider)]" />
          {fitness.tests.length === 0 ? (
            <p className="mb-8 text-sm text-muted-foreground">
              No tests yet. A fitness test measures your FTP, MAP and threshold heart rate and sets your zones from them.
            </p>
          ) : (
            <>
              {latestTest ? (
                <p className="mb-3 text-sm text-muted-foreground">
                  Last valid test {formatTestDate(latestTest.takenAt)}
                  {latestTest.result.riderProfile ? ` · ${latestTest.result.riderProfile} profile` : ""}
                  {latestTest.result.vo2maxEst !== null ? ` · VO₂max ≈ ${Math.round(latestTest.result.vo2maxEst)}` : ""}
                </p>
              ) : null}
              <Table className="mb-8">
                <TableHeader>
                  <TableRow className={cn(zoneRowClass, "border-b-2 hover:bg-transparent")}>
                    {["Date", "Test", "FTP", "MAP", "Threshold HR", "Status"].map((heading) => (
                      <TableHead key={heading} className={zoneHeadClass}>
                        {heading}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {fitness.tests.map((test) => (
                    <TableRow key={test.id} className={zoneRowClass}>
                      <TableCell className={zoneCellClass}>{formatTestDate(test.takenAt)}</TableCell>
                      <TableCell className={zoneCellClass}>{test.result.variant === "full" ? "Full" : "Quick ramp"}</TableCell>
                      <TableCell className={cn(zoneCellClass, "tabular-nums")}>
                        {test.result.ftpWatts !== null ? `${test.result.ftpWatts} W` : "—"}
                      </TableCell>
                      <TableCell className={cn(zoneCellClass, "tabular-nums")}>
                        {test.result.mapWatts !== null ? `${test.result.mapWatts} W` : "—"}
                      </TableCell>
                      <TableCell className={cn(zoneCellClass, "tabular-nums")}>
                        {test.result.thresholdHrBpm !== null ? `${test.result.thresholdHrBpm} bpm` : "—"}
                      </TableCell>
                      <TableCell className={cn(zoneCellClass, zoneMutedCellClass)}>
                        {!test.result.valid ? "Not valid" : test.appliedAt ? "Applied" : "Not applied"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </>
          )}
        </>
      ) : null}

      <h2>Training zones</h2>
      <Separator className="my-4 h-[2px] bg-[var(--color-divider)]" />
      <Table className="mb-8" aria-label="Power zones">
        <TableHeader>
          <TableRow className={cn(zoneRowClass, "border-b-2 hover:bg-transparent")}>
            {["Zone", "Name", "Range", "Power"].map((heading) => (
              <TableHead key={heading} className={zoneHeadClass}>
                {heading}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {powerZones.map((zone, index) => (
            <TableRow key={zone.key} className={zoneRowClass}>
              <TableCell className={zoneCellClass}>{index + 1}</TableCell>
              <TableCell className={zoneCellClass}>{zone.label}</TableCell>
              <TableCell className={cn(zoneCellClass, zoneMutedCellClass, "tabular-nums")}>
                {zone.maxWatts === null
                  ? `${Math.round((zone.minWatts / currentFtp) * 100)}%+`
                  : `${Math.round((zone.minWatts / currentFtp) * 100)}–${Math.round((zone.maxWatts / currentFtp) * 100)}%`}
              </TableCell>
              <TableCell className={cn(zoneCellClass, "tabular-nums")}>
                {zone.maxWatts === null ? `${zone.minWatts}+ W` : `${zone.minWatts}–${zone.maxWatts} W`}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {hrZones ? (
        <Table className="mb-8" aria-label="Heart-rate zones">
          <TableHeader>
            <TableRow className={cn(zoneRowClass, "border-b-2 hover:bg-transparent")}>
              {["Zone", "Name", "Heart rate"].map((heading) => (
                <TableHead key={heading} className={zoneHeadClass}>
                  {heading}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {hrZones.map((zone) => (
              <TableRow key={zone.key} className={zoneRowClass}>
                <TableCell className={zoneCellClass}>{zone.key.toUpperCase()}</TableCell>
                <TableCell className={zoneCellClass}>{zone.label}</TableCell>
                <TableCell className={cn(zoneCellClass, "tabular-nums")}>
                  {zone.maxBpm === null ? `${zone.minBpm}+ bpm` : `${zone.minBpm}–${zone.maxBpm} bpm`}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <p className="mb-8 text-sm text-muted-foreground">
          Heart-rate zones appear once you have a threshold heart rate — from a fitness test or entered above.
        </p>
      )}
    </main>
  );
};
