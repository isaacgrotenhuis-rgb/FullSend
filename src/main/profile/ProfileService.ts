import type { Repositories } from "@main/database/repositories";
import { DEFAULT_RAMP_IN_SEC, type UpdateProfileRequest, type UserProfile } from "@shared/ipc/contracts";

type ProfileRow = {
  name: string | null;
  email: string | null;
  ftp_watts: number | null;
  weight_kg: number | null;
  map_watts: number | null;
  threshold_hr_bpm: number | null;
  max_hr_bpm: number | null;
  ramp_in_sec: number | null;
  onboarding_completed_at: string | null;
};

// Returned when no row has been written yet (first launch, before onboarding
// runs) — an object rather than null so callers never have to null-check the
// whole profile, only its individual fields.
const emptyProfile: UserProfile = {
  name: null,
  email: null,
  ftpWatts: null,
  weightKg: null,
  mapWatts: null,
  thresholdHrBpm: null,
  maxHrBpm: null,
  rampInSec: DEFAULT_RAMP_IN_SEC,
  onboardingCompletedAt: null
};

const toProfile = (row: ProfileRow | undefined): UserProfile => {
  if (!row) return emptyProfile;
  return {
    name: row.name,
    email: row.email,
    ftpWatts: row.ftp_watts,
    weightKg: row.weight_kg,
    mapWatts: row.map_watts ?? null,
    thresholdHrBpm: row.threshold_hr_bpm ?? null,
    maxHrBpm: row.max_hr_bpm ?? null,
    rampInSec: row.ramp_in_sec ?? DEFAULT_RAMP_IN_SEC,
    onboardingCompletedAt: row.onboarding_completed_at
  };
};

export class ProfileService {
  constructor(private readonly repositories: Repositories) {}

  getProfile(): UserProfile {
    return toProfile(this.repositories.profile.get() as ProfileRow | undefined);
  }

  updateProfile(input: UpdateProfileRequest): UserProfile {
    // Forward as-is, not spread into a fixed literal — a literal would set
    // every key (even ones the caller omitted), which defeats
    // ProfileRepository.upsert's omitted-vs-null distinction.
    this.repositories.profile.upsert(input);
    return this.getProfile();
  }

  completeOnboarding(): UserProfile {
    this.repositories.profile.completeOnboarding();
    return this.getProfile();
  }
}
