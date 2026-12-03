import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applySchema } from "@main/database/schema";
import { Repositories } from "@main/database/repositories";
import { ProfileService } from "@main/profile/ProfileService";
import { DEFAULT_RAMP_IN_SEC } from "@shared/ipc/contracts";

describe("ProfileService ramp-in", () => {
  let db: Database.Database;
  let service: ProfileService;

  beforeEach(() => {
    db = new Database(":memory:");
    applySchema(db);
    service = new ProfileService(new Repositories(db));
  });

  afterEach(() => {
    db.close();
  });

  it("defaults to 3 seconds before any profile exists", () => {
    expect(DEFAULT_RAMP_IN_SEC).toBe(3);
    expect(service.getProfile().rampInSec).toBe(3);
  });

  it("keeps the rider's value, leaves it alone when omitted, and resets to the default on null", () => {
    expect(service.updateProfile({ rampInSec: 8 }).rampInSec).toBe(8);
    expect(service.updateProfile({ ftpWatts: 250 }).rampInSec).toBe(8);
    expect(service.updateProfile({ rampInSec: 0 }).rampInSec).toBe(0);
    expect(service.updateProfile({ rampInSec: null }).rampInSec).toBe(DEFAULT_RAMP_IN_SEC);
  });
});
