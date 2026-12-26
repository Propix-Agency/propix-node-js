import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import dns from "node:dns";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import Address from "../../models/address/address.model.js";
import Building from "../../models/address/building.model.js";
import City from "../../models/address/city.model.js";
import Country from "../../models/address/country.model.js";
import Region from "../../models/address/region.model.js";
import Street from "../../models/address/street.model.js";

import { SUPPORTED_LANGUAGES } from "../../models/shared/localization/localization.constants.js";

import {
  createAddress,
  updateAddress,
  validateServiceScope,
} from "./address.service.js";

const MONGODB_TEST_URI = process.env.MONGODB_TEST_URI;

const describeIntegration = describe.skipIf(!MONGODB_TEST_URI);

const createLocalizedName = (englishName, arabicName) =>
  new Map(
    SUPPORTED_LANGUAGES.map((language) => [
      language,
      language === "ar" ? arabicName : `${englishName} ${language}`,
    ]),
  );

describeIntegration(
  "Address Module Integration",
  () => {
    const suffix = randomUUID();

    let isConnected = false;

    const createdIds = {
      countries: [],
      cities: [],
      regions: [],
      streets: [],
      buildings: [],
      addresses: [],
    };

    let country;
    let city;
    let region;
    let street;
    let building;
    let address;

    beforeAll(async () => {
      const dnsServers = process.env.MONGODB_DNS_SERVERS?.split(",")
        .map((server) => server.trim())
        .filter(Boolean);

      if (dnsServers?.length) {
        dns.setServers(dnsServers);
      }

      // Validate the test database connection string.
      if (
        typeof MONGODB_TEST_URI !== "string" ||
        !/^mongodb(\+srv)?:\/\//.test(MONGODB_TEST_URI)
      ) {
        throw new Error(
          "Invalid MONGODB_TEST_URI. " +
            "It must start with mongodb:// or mongodb+srv://",
        );
      }

      // Connect only to the dedicated test database.
      await mongoose.connect(MONGODB_TEST_URI, {
        serverSelectionTimeoutMS: 10000,
        connectTimeoutMS: 10000,
      });

      isConnected = true;

      // Ensure all model indexes are created.
      await Promise.all([
        Country.init(),
        City.init(),
        Region.init(),
        Street.init(),
        Building.init(),
        Address.init(),
      ]);

      // Create geographic hierarchy.
      // Create geographic hierarchy.
      country = await Country.create({
        name: createLocalizedName("Lebanon", "لبنان"),
        code: "LB",
      });

      createdIds.countries.push(country._id);

      city = await City.create({
        name: createLocalizedName("Beirut", "بيروت"),
        slug: `beirut-${suffix}`,
        country: country._id,
      });

      createdIds.cities.push(city._id);

      region = await Region.create({
        name: createLocalizedName("Hamra", "الحمرا"),
        slug: `hamra-${suffix}`,
        city: city._id,
      });

      createdIds.regions.push(region._id);

      street = await Street.create({
        name: createLocalizedName("Bliss Street", "شارع بليس"),
        slug: `bliss-street-${suffix}`,
        region: region._id,
      });

      createdIds.streets.push(street._id);

      building = await Building.create({
        name: createLocalizedName("Building 25", "المبنى 25"),
        slug: `building-25-${suffix}`,
        street: street._id,
      });

      createdIds.buildings.push(building._id);

      address = await Address.create({
        country: country._id,
        city: city._id,
        region: region._id,
        street: street._id,
        building: building._id,
        floor: "4",
        additionalDetails: "Near the university",
        location: {
          type: "Point",
          coordinates: [35.4955, 33.8989],
        },
      });

      createdIds.addresses.push(address._id);
    }, 30000);

    afterAll(async () => {
      // Do not attempt cleanup if the database connection failed.
      if (!isConnected) {
        return;
      }

      try {
        // Delete only documents created by this test suite.
        await Promise.all([
          Address.deleteMany({
            _id: { $in: createdIds.addresses },
          }),

          Building.deleteMany({
            _id: { $in: createdIds.buildings },
          }),

          Street.deleteMany({
            _id: { $in: createdIds.streets },
          }),

          Region.deleteMany({
            _id: { $in: createdIds.regions },
          }),

          City.deleteMany({
            _id: { $in: createdIds.cities },
          }),

          Country.deleteMany({
            _id: { $in: createdIds.countries },
          }),
        ]);
      } finally {
        await mongoose.disconnect();
        isConnected = false;
      }
    }, 30000);

    it("should create all geographic hierarchy levels", () => {
      expect(country).toBeDefined();

      expect(city.country.toString()).toBe(country._id.toString());

      expect(region.city.toString()).toBe(city._id.toString());

      expect(street.region.toString()).toBe(region._id.toString());

      expect(building.street.toString()).toBe(street._id.toString());
    });

    it("should prevent duplicate cities within the same country", async () => {
      await expect(
        City.create({
          name: city.name,
          slug: city.slug,
          country: country._id,
        }),
      ).rejects.toMatchObject({
        code: 11000,
      });
    });

    it("should save and populate address references", async () => {
      const savedAddress = await Address.findById(address._id)
        .populate("country")
        .populate("city")
        .populate("region")
        .populate("street")
        .populate("building");

      expect(savedAddress).not.toBeNull();

      expect(savedAddress.country._id.toString()).toBe(country._id.toString());

      expect(savedAddress.city._id.toString()).toBe(city._id.toString());

      expect(savedAddress.region._id.toString()).toBe(region._id.toString());

      expect(savedAddress.street._id.toString()).toBe(street._id.toString());

      expect(savedAddress.building._id.toString()).toBe(
        building._id.toString(),
      );

      expect(savedAddress.floor).toBe("4");
    });

    it("should create the actual 2dsphere index in MongoDB", async () => {
      const indexes = await Address.collection.indexes();

      const geoIndex = indexes.find(
        (index) => index.key?.location === "2dsphere",
      );

      expect(geoIndex).toBeDefined();
    });

    it("should find nearby addresses using geospatial queries", async () => {
      const nearbyAddresses = await Address.find({
        location: {
          $near: {
            $geometry: {
              type: "Point",
              coordinates: [35.4955, 33.8989],
            },
            $maxDistance: 1000,
          },
        },
      });

      expect(nearbyAddresses.length).toBeGreaterThan(0);

      expect(
        nearbyAddresses.some(
          (item) => item._id.toString() === address._id.toString(),
        ),
      ).toBe(true);
    });

    it("should create an address through the service with valid references", async () => {
      const serviceAddress = await createAddress({
        country: country._id,
        city: city._id,
        region: region._id,
        street: street._id,
        building: building._id,
        floor: "2",
      });

      createdIds.addresses.push(serviceAddress._id);

      expect(serviceAddress).toBeDefined();
      expect(serviceAddress.country.toString()).toBe(country._id.toString());
      expect(serviceAddress.city.toString()).toBe(city._id.toString());
    });

    it("should reject a city belonging to another country", async () => {
      const anotherCountry = await Country.create({
        name: createLocalizedName("Another Country", "دولة أخرى"),
        code: "AC",
      });

      createdIds.countries.push(anotherCountry._id);

      await expect(
        createAddress({
          country: anotherCountry._id,
          city: city._id,
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "ADDRESS_HIERARCHY_MISMATCH",
      });
    });

    it("should reject a region belonging to another city", async () => {
      const anotherCity = await City.create({
        name: createLocalizedName("Another City", "مدينة أخرى"),
        slug: `another-city-${suffix}`,
        country: country._id,
      });

      createdIds.cities.push(anotherCity._id);

      await expect(
        createAddress({
          country: country._id,
          city: anotherCity._id,
          region: region._id,
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "ADDRESS_HIERARCHY_MISMATCH",
      });
    });

    it("should reject a street belonging to another region", async () => {
      const anotherRegion = await Region.create({
        name: createLocalizedName("Another Region", "منطقة أخرى"),
        slug: `another-region-${suffix}`,
        city: city._id,
      });

      createdIds.regions.push(anotherRegion._id);

      await expect(
        createAddress({
          country: country._id,
          city: city._id,
          region: anotherRegion._id,
          street: street._id,
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "ADDRESS_HIERARCHY_MISMATCH",
      });
    });

    it("should reject a building belonging to another street", async () => {
      const anotherStreet = await Street.create({
        name: createLocalizedName("Another Street", "شارع آخر"),
        slug: `another-street-${suffix}`,
        region: region._id,
      });

      createdIds.streets.push(anotherStreet._id);

      await expect(
        createAddress({
          country: country._id,
          city: city._id,
          region: region._id,
          street: anotherStreet._id,
          building: building._id,
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "ADDRESS_HIERARCHY_MISMATCH",
      });
    });

    it("should reject references that do not exist", async () => {
      const missingCityId = new mongoose.Types.ObjectId();

      await expect(
        createAddress({
          country: country._id,
          city: missingCityId,
        }),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: "NOT_FOUND",
      });
    });

    it("should reject malformed ObjectId references", async () => {
      await expect(
        createAddress({
          country: country._id,
          city: "invalid-object-id",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_REFERENCE",
      });
    });

    it("should validate merged references when updating an address", async () => {
      const anotherCountry = await Country.create({
        name: createLocalizedName("Another Country", "دولة أخرى"),
        code: "AD",
      });

      createdIds.countries.push(anotherCountry._id);

      await expect(
        updateAddress(address._id, {
          country: anotherCountry._id,
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "ADDRESS_HIERARCHY_MISMATCH",
      });

      // The original address must remain unchanged.
      const unchangedAddress = await Address.findById(address._id);

      expect(unchangedAddress.country.toString()).toBe(country._id.toString());
    });

    describe("validateServiceScope", () => {
      it("should return an empty array for an empty service scope", async () => {
        await expect(validateServiceScope([])).resolves.toEqual([]);
      });

      it("should return an empty array when service scope is omitted", async () => {
        await expect(validateServiceScope()).resolves.toEqual([]);
      });

      it("should reject a non-array service scope", async () => {
        await expect(
          validateServiceScope({ area_type: "city", area_id: city._id }),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_SERVICE_SCOPE",
        });
      });

      it.each([null, undefined, "city", 123, true, []])(
        "should reject an invalid service scope item: %s",
        async (area) => {
          await expect(validateServiceScope([area])).rejects.toMatchObject({
            statusCode: 400,
            code: "INVALID_SERVICE_SCOPE",
          });
        },
      );

      it("should reject unsupported fields in a service scope item", async () => {
        await expect(
          validateServiceScope([
            {
              area_type: "city",
              area_id: city._id,
              name: "Beirut",
            },
          ]),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_SERVICE_SCOPE_FIELDS",
        });
      });

      it.each(["country", "street", "building", undefined])(
        "should reject an unsupported area type: %s",
        async (area_type) => {
          await expect(
            validateServiceScope([
              {
                area_type,
                area_id: city._id,
              },
            ]),
          ).rejects.toMatchObject({
            statusCode: 400,
            code: "INVALID_SERVICE_SCOPE_TYPE",
          });
        },
      );

      it("should reject an invalid ObjectId", async () => {
        await expect(
          validateServiceScope([
            {
              area_type: "city",
              area_id: "invalid-object-id",
            },
          ]),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_REFERENCE",
        });
      });

      it("should reject a missing area_id", async () => {
        await expect(
          validateServiceScope([
            {
              area_type: "city",
            },
          ]),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_SERVICE_SCOPE_ID",
        });
      });

      it("should reject a city that does not exist", async () => {
        const missingCityId = new mongoose.Types.ObjectId();

        await expect(
          validateServiceScope([
            {
              area_type: "city",
              area_id: missingCityId,
            },
          ]),
        ).rejects.toMatchObject({
          statusCode: 404,
          code: "NOT_FOUND",
        });
      });

      it("should reject an inactive city", async () => {
        const cityRecord = await City.findById(city._id);
        cityRecord.isActive = false;
        await cityRecord.save();

        try {
          await expect(
            validateServiceScope([
              {
                area_type: "city",
                area_id: city._id,
              },
            ]),
          ).rejects.toMatchObject({
            statusCode: 400,
            code: "INACTIVE_REFERENCE",
          });
        } finally {
          const activeCity = await City.findById(city._id);
          activeCity.isActive = true;
          await activeCity.save();
        }
      });

      it("should reject a region that does not exist", async () => {
        const missingRegionId = new mongoose.Types.ObjectId();

        await expect(
          validateServiceScope([
            {
              area_type: "region",
              area_id: missingRegionId,
            },
          ]),
        ).rejects.toMatchObject({
          statusCode: 404,
          code: "NOT_FOUND",
        });
      });

      it("should reject an inactive region", async () => {
        const regionRecord = await Region.findById(region._id);
        regionRecord.isActive = false;
        await regionRecord.save();

        try {
          await expect(
            validateServiceScope([
              {
                area_type: "region",
                area_id: region._id,
              },
            ]),
          ).rejects.toMatchObject({
            statusCode: 400,
            code: "INACTIVE_REFERENCE",
          });
        } finally {
          const activeRegion = await Region.findById(region._id);
          activeRegion.isActive = true;
          await activeRegion.save();
        }
      });

      it("should reject a region whose parent city is inactive", async () => {
        const cityRecord = await City.findById(city._id);
        cityRecord.isActive = false;
        await cityRecord.save();

        try {
          await expect(
            validateServiceScope([
              {
                area_type: "region",
                area_id: region._id,
              },
            ]),
          ).rejects.toMatchObject({
            statusCode: 400,
            code: "INACTIVE_REFERENCE",
          });
        } finally {
          const activeCity = await City.findById(city._id);
          activeCity.isActive = true;
          await activeCity.save();
        }
      });

      it("should reject duplicate city selections", async () => {
        await expect(
          validateServiceScope([
            {
              area_type: "city",
              area_id: city._id,
            },
            {
              area_type: "city",
              area_id: city._id,
            },
          ]),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "DUPLICATE_SERVICE_SCOPE",
        });
      });

      it("should reject duplicate region selections", async () => {
        await expect(
          validateServiceScope([
            {
              area_type: "region",
              area_id: region._id,
            },
            {
              area_type: "region",
              area_id: region._id,
            },
          ]),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "DUPLICATE_SERVICE_SCOPE",
        });
      });

      it("should reject selecting a city together with one of its regions", async () => {
        await expect(
          validateServiceScope([
            {
              area_type: "city",
              area_id: city._id,
            },
            {
              area_type: "region",
              area_id: region._id,
            },
          ]),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "OVERLAPPING_SERVICE_SCOPE",
        });
      });

      it("should reject city and region overlap regardless of selection order", async () => {
        await expect(
          validateServiceScope([
            {
              area_type: "region",
              area_id: region._id,
            },
            {
              area_type: "city",
              area_id: city._id,
            },
          ]),
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "OVERLAPPING_SERVICE_SCOPE",
        });
      });

      it("should allow multiple regions belonging to the same city", async () => {
        const anotherRegion = await Region.create({
          name: createLocalizedName("Another Region", "منطقة أخرى"),
slug: `multiple-regions-${suffix}`,
          city: city._id,
        });

        createdIds.regions.push(anotherRegion._id);

        const result = await validateServiceScope([
          {
            area_type: "region",
            area_id: region._id,
          },
          {
            area_type: "region",
            area_id: anotherRegion._id,
          },
        ]);

        expect(result).toEqual([
          {
            area_type: "region",
            area_id: region._id.toString(),
          },
          {
            area_type: "region",
            area_id: anotherRegion._id.toString(),
          },
        ]);
      });

      it("should allow selecting multiple different cities", async () => {
        const anotherCity = await City.create({
          name: createLocalizedName("Another City", "مدينة أخرى"),
          slug: `multiple-cities-${suffix}`,
          country: country._id,
        });

        createdIds.cities.push(anotherCity._id);

        const result = await validateServiceScope([
          {
            area_type: "city",
            area_id: city._id,
          },
          {
            area_type: "city",
            area_id: anotherCity._id,
          },
        ]);

        expect(result).toHaveLength(2);
        expect(result[0].area_id.toString()).toBe(city._id.toString());
        expect(result[1].area_id.toString()).toBe(anotherCity._id.toString());
      });
    });
  },
  30000,
);
