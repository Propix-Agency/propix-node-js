
import mongoose from "mongoose";
import { describe, it, expect } from "vitest";

import BrokerProfile, {
  BROKER_TYPES,
  BROKER_AREA_TYPES,
} from "./broker.model.js";

describe("BrokerProfile Model", () => {
  const validBroker = {
    user_id: new mongoose.Types.ObjectId(),
    broker_type: "independent",
    languages: ["ar", "en"],
  };

  it("should create a valid broker profile", async () => {
    const broker = new BrokerProfile(validBroker);

    await expect(broker.validate()).resolves.toBeUndefined();

    expect(broker.user_id).toEqual(validBroker.user_id);
    expect(broker.broker_type).toBe("independent");
    expect(broker.languages).toEqual(["ar", "en"]);
  });

  it("should require user_id", async () => {
    const broker = new BrokerProfile({
      broker_type: "independent",
      languages: ["ar"],
    });

    await expect(broker.validate()).rejects.toThrow();
  });

  it("should require broker_type", async () => {
    const broker = new BrokerProfile({
      user_id: new mongoose.Types.ObjectId(),
      languages: ["ar"],
    });

    await expect(broker.validate()).rejects.toThrow();
  });

  it("should accept all supported broker types", async () => {
    for (const brokerType of BROKER_TYPES) {
      const broker = new BrokerProfile({
        ...validBroker,
        broker_type: brokerType,
      });

      await expect(broker.validate()).resolves.toBeUndefined();
    }
  });

  it("should reject an unsupported broker type", async () => {
    const broker = new BrokerProfile({
      ...validBroker,
      broker_type: "company_owner",
    });

    await expect(broker.validate()).rejects.toThrow();
  });

  it("should allow business_name to be omitted", async () => {
    const broker = new BrokerProfile(validBroker);

    await expect(broker.validate()).resolves.toBeUndefined();
    expect(broker.business_name).toBeNull();
  });

  it("should accept and trim business_name", () => {
    const broker = new BrokerProfile({
      ...validBroker,
      business_name: "  Propix Realty  ",
    });

    expect(broker.business_name).toBe("Propix Realty");
  });

  it("should reject business_name longer than 120 characters", async () => {
    const broker = new BrokerProfile({
      ...validBroker,
      business_name: "A".repeat(121),
    });

    await expect(broker.validate()).rejects.toThrow();
  });

  it("should allow bio to be omitted", () => {
    const broker = new BrokerProfile(validBroker);

    expect(broker.bio).toBeNull();
  });

  it("should trim bio", () => {
    const broker = new BrokerProfile({
      ...validBroker,
      bio: "  Real estate broker  ",
    });

    expect(broker.bio).toBe("Real estate broker");
  });

  it("should reject bio longer than 500 characters", async () => {
    const broker = new BrokerProfile({
      ...validBroker,
      bio: "A".repeat(501),
    });

    await expect(broker.validate()).rejects.toThrow();
  });

  it("should require at least one language", async () => {
    const broker = new BrokerProfile({
      ...validBroker,
      languages: [],
    });

    await expect(broker.validate()).rejects.toThrow();
  });

  it("should trim and lowercase language codes", () => {
    const broker = new BrokerProfile({
      ...validBroker,
      languages: [" AR ", "EN"],
    });

    expect(broker.languages).toEqual(["ar", "en"]);
  });

  it("should reject language codes longer than 10 characters", async () => {
    const broker = new BrokerProfile({
      ...validBroker,
      languages: ["a".repeat(11)],
    });

    await expect(broker.validate()).rejects.toThrow();
  });

  it("should use an empty array as the default service_areas", () => {
    const broker = new BrokerProfile(validBroker);

    expect(broker.service_areas).toEqual([]);
  });

  it("should accept a city as a service area", async () => {
    const cityId = new mongoose.Types.ObjectId();

    const broker = new BrokerProfile({
      ...validBroker,
      service_areas: [
        {
          area_type: "city",
          area_id: cityId,
        },
      ],
    });

    await expect(broker.validate()).resolves.toBeUndefined();

    expect(broker.service_areas[0].area_type).toBe("city");
    expect(broker.service_areas[0].area_id).toEqual(cityId);
  });

  it("should accept a region as a service area", async () => {
    const regionId = new mongoose.Types.ObjectId();

    const broker = new BrokerProfile({
      ...validBroker,
      service_areas: [
        {
          area_type: "region",
          area_id: regionId,
        },
      ],
    });

    await expect(broker.validate()).resolves.toBeUndefined();

    expect(broker.service_areas[0].area_type).toBe("region");
    expect(broker.service_areas[0].area_id).toEqual(regionId);
  });

  it("should accept multiple service areas", async () => {
    const broker = new BrokerProfile({
      ...validBroker,
      service_areas: [
        {
          area_type: "city",
          area_id: new mongoose.Types.ObjectId(),
        },
        {
          area_type: "region",
          area_id: new mongoose.Types.ObjectId(),
        },
      ],
    });

    await expect(broker.validate()).resolves.toBeUndefined();
    expect(broker.service_areas).toHaveLength(2);
  });

  it("should reject an unsupported service area type", async () => {
    const broker = new BrokerProfile({
      ...validBroker,
      service_areas: [
        {
          area_type: "country",
          area_id: new mongoose.Types.ObjectId(),
        },
      ],
    });

    await expect(broker.validate()).rejects.toThrow();
  });

  it("should require area_type in service areas", async () => {
    const broker = new BrokerProfile({
      ...validBroker,
      service_areas: [
        {
          area_id: new mongoose.Types.ObjectId(),
        },
      ],
    });

    await expect(broker.validate()).rejects.toThrow();
  });

  it("should require area_id in service areas", async () => {
    const broker = new BrokerProfile({
      ...validBroker,
      service_areas: [
        {
          area_type: "city",
        },
      ],
    });

    await expect(broker.validate()).rejects.toThrow();
  });

  it("should reject duplicate service areas", async () => {
    const cityId = new mongoose.Types.ObjectId();

    const broker = new BrokerProfile({
      ...validBroker,
      service_areas: [
        {
          area_type: "city",
          area_id: cityId,
        },
        {
          area_type: "city",
          area_id: cityId,
        },
      ],
    });

    await expect(broker.validate()).rejects.toThrow();
  });

  it("should not create subdocument IDs for service areas", () => {
    const broker = new BrokerProfile({
      ...validBroker,
      service_areas: [
        {
          area_type: "city",
          area_id: new mongoose.Types.ObjectId(),
        },
      ],
    });

    expect(broker.service_areas[0]._id).toBeUndefined();
  });

  it("should resolve the City reference dynamically", () => {
    const areaIdPath = BrokerProfile.schema
      .path("service_areas")
      .schema.path("area_id");

    const ref = areaIdPath.options.ref;

    expect(ref.call({ area_type: "city" })).toBe("City");
  });

  it("should resolve the Region reference dynamically", () => {
    const areaIdPath = BrokerProfile.schema
      .path("service_areas")
      .schema.path("area_id");

    const ref = areaIdPath.options.ref;

    expect(ref.call({ area_type: "region" })).toBe("Region");
  });

  it("should allow license_number to be omitted", () => {
    const broker = new BrokerProfile(validBroker);

    expect(broker.license_number).toBeNull();
  });

  it("should trim license_number", () => {
    const broker = new BrokerProfile({
      ...validBroker,
      license_number: "  LIC-12345  ",
    });

    expect(broker.license_number).toBe("LIC-12345");
  });

  it("should reject license_number longer than 100 characters", async () => {
    const broker = new BrokerProfile({
      ...validBroker,
      license_number: "A".repeat(101),
    });

    await expect(broker.validate()).rejects.toThrow();
  });

  it("should reject unknown root-level fields", () => {
    expect(
      () =>
        new BrokerProfile({
          ...validBroker,
          followers: [],
        }),
    ).toThrow(mongoose.Error.StrictModeError);
  });

  it("should use the User model reference", () => {
    expect(
      BrokerProfile.schema.path("user_id").options.ref,
    ).toBe("User");
  });

  it("should make user_id required and immutable", () => {
    const userIdPath = BrokerProfile.schema.path("user_id");

    expect(userIdPath.isRequired).toBe(true);
    expect(userIdPath.options.immutable).toBe(true);
  });

  it("should define timestamps", () => {
    expect(BrokerProfile.schema.options.timestamps).toBe(true);
  });

  it("should not define the default version key", () => {
    expect(BrokerProfile.schema.options.versionKey).toBe(false);
  });

  it("should define strict throw mode", () => {
    expect(BrokerProfile.schema.options.strict).toBe("throw");
  });

  it("should define a unique user_id index", () => {
    const indexes = BrokerProfile.schema.indexes();

    expect(indexes).toContainEqual([
      { user_id: 1 },
      { unique: true },
    ]);
  });

  it("should expose the supported broker and area types", () => {
    expect(BROKER_TYPES).toEqual([
      "independent",
      "agency",
      "company",
    ]);

    expect(BROKER_AREA_TYPES).toEqual([
      "city",
      "region",
    ]);
  });

  it("should register the model as BrokerProfile", () => {
    expect(BrokerProfile.modelName).toBe("BrokerProfile");
  });
});
