import { describe, expect, it } from "vitest";
import User from "../modules/models/user/user.model.js";

describe("User model", () => {
  it("defaults new accounts to pending", () => {
    const user = new User();
    expect(user.accountStatus).toBe("pending");
  });

  it("builds a full name from available name parts", () => {
    const user = new User({ firstName: "Abed", lastName: "Slayman" });
    expect(user.fullName).toBe("Abed Slayman");
  });

  it("accepts a valid GeoJSON point in longitude-latitude order", async () => {
    const user = new User({
      location: { type: "Point", coordinates: [35.5, 33.9] },
    });
    await expect(user.validate()).resolves.toBeUndefined();
  });

  it("rejects invalid GeoJSON coordinates", async () => {
    const user = new User({
      location: { type: "Point", coordinates: [220, 33.9] },
    });
    await expect(user.validate()).rejects.toBeDefined();
  });

  it("does not require aliasName to be unique", () => {
    const first = new User({ aliasName: "AbLoper" });
    const second = new User({ aliasName: "AbLoper" });
    expect(first.aliasName).toBe(second.aliasName);
  });
});
