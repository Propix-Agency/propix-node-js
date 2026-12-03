import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import dns from "node:dns";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

// Apply the same DNS configuration used by connectDatabase.js
// before loading modules that may communicate with MongoDB.
dns.setServers(["8.8.8.8", "1.1.1.1"]);

// Load database-related modules only after configuring DNS.
const [
  { default: mongoose },
  { default: request },
  { default: app },
  { default: GeographicEntity },
  { default: Address },
  geographicEntityService,
  addressService,
  geographicDataImporter,
] = await Promise.all([
  import("mongoose"),
  import("supertest"),
  import("../app.js"),
  import("../modules/models/geographicEntity/geographicEntity.model.js"),
  import("../modules/models/address/address.model.js"),
  import("../modules/models/geographicEntity/geographicEntity.service.js"),
  import("../modules/models/address/address.service.js"),
  import("../modules/dataImport/geographic/geographicDataImporter.js"),
]);

const {
  createGeographicEntity,
  findGeographicEntityById,
  findGeographicEntityBySource,
  findGeographicChildren,
  searchGeographicEntities,
  deactivateGeographicEntity,
  reactivateGeographicEntity,
} = geographicEntityService;

const {
  createAddress,
  findAddressById,
  updateAddress,
  findAddressesNearby,
  deactivateAddress,
  reactivateAddress,
} = addressService;

const { importLebanonGeographicData, validateGeographicImportIndexes } =
  geographicDataImporter;

const TEST_URI = process.env.MONGODB_TEST_URI;

function assertDedicatedTestDatabase(uri) {
  let databaseName;
  try {
    const parsed = new URL(uri);
    databaseName = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
  } catch {
    throw new Error("MONGODB_TEST_URI must be a valid MongoDB connection URI.");
  }

  if (!databaseName || !/(^|[_-])test([_-]|$)/i.test(databaseName)) {
    throw new Error(
      'Refusing to run integration tests: the database name in MONGODB_TEST_URI must contain a distinct "test" segment (for example, propix_test).',
    );
  }

  return databaseName;
}

const countryPayload = (sourceId = "integration-country") => ({
  entityType: "country",
  category: "administrative",
  countryCode: "LB",
  parent: null,
  ancestors: [],
  level: 0,
  names: [
    { value: "Lebanon", language: "en", isPreferred: true, source: "manual" },
  ],
  primaryName: "Lebanon",
  sourceReferences: [{ source: "manual", sourceId }],
});

const point = (longitude = 35.5, latitude = 33.9) => ({
  type: "Point",
  coordinates: [longitude, latitude],
});

async function clearGeographicCollections() {
  // Deliberately clear only collections owned by this integration suite.
  await Address.deleteMany({});
  await GeographicEntity.deleteMany({});
}

function makeGeoNamesRow({
  id,
  name,
  asciiName = name,
  alternateNames = "",
  latitude = "33.895",
  longitude = "35.482",
  featureClass = "P",
  featureCode = "PPL",
  countryCode = "LB",
  admin1Code = "04",
  admin2Code = "01",
  population = "10000",
  elevation = "20",
  timezone = "Asia/Beirut",
}) {
  const columns = Array(19).fill("");
  columns[0] = String(id);
  columns[1] = name;
  columns[2] = asciiName;
  columns[3] = alternateNames;
  columns[4] = latitude;
  columns[5] = longitude;
  columns[6] = featureClass;
  columns[7] = featureCode;
  columns[8] = countryCode;
  columns[10] = admin1Code;
  columns[11] = admin2Code;
  columns[14] = population;
  columns[15] = elevation;
  columns[17] = timezone;
  columns[18] = "2026-01-01";
  return columns.join("\t");
}

async function createGeoNamesFixture() {
  const directory = await fs.mkdtemp(
    path.join(os.tmpdir(), "propix-geonames-"),
  );
  const countryInfo = Array(19).fill("");
  countryInfo[0] = "LB";
  countryInfo[4] = "Lebanon";
  countryInfo[16] = "272103";

  await fs.writeFile(
    path.join(directory, "countryInfo.txt"),
    `# fixture\n${countryInfo.join("\t")}\n`,
  );
  await fs.writeFile(
    path.join(directory, "admin1CodesASCII.txt"),
    "LB.04\tBeirut\tBeirut\t276780\n",
  );
  await fs.writeFile(
    path.join(directory, "admin2Codes.txt"),
    "LB.04.01\tBeirut District\tBeirut District\t1234567\n",
  );
  await fs.writeFile(
    path.join(directory, "LB.txt"),
    [
      makeGeoNamesRow({ id: 1001, name: "Hamra", alternateNames: "حمرا" }),
      makeGeoNamesRow({
        id: 1002,
        name: "Fixture Mountain",
        featureClass: "T",
        featureCode: "MT",
      }),
    ].join("\n") + "\n",
  );

  return directory;
}

test(
  "Geographic module integration (MongoDB, services, importer, and HTTP API)",
  {
    skip:
      !TEST_URI &&
      "Set MONGODB_TEST_URI to a dedicated test database to run integration tests.",
  },
  async (t) => {
    const configuredDatabaseName = assertDedicatedTestDatabase(TEST_URI);
    const isolatedDatabaseName = `${configuredDatabaseName}_${process.pid}_${randomUUID().slice(0, 8)}`;

    await mongoose.connect(TEST_URI, {
      dbName: isolatedDatabaseName,
      serverSelectionTimeoutMS: 7000,
    });

    t.after(async () => {
      try {
        // This database name is unique to this test process; no configured database is dropped.
        await mongoose.connection.dropDatabase();
      } finally {
        await mongoose.disconnect();
      }
    });

    assert.equal(mongoose.connection.name, isolatedDatabaseName);
    await GeographicEntity.init();
    await Address.init();

    await t.test(
      "GeographicEntity services create, query, search, and change entity status",
      async () => {
        await clearGeographicCollections();
        const country = await createGeographicEntity(
          countryPayload("service-country"),
        );
        const admin1 = await createGeographicEntity({
          entityType: "admin1",
          category: "administrative",
          countryCode: "LB",
          parent: country._id,
          ancestors: [country._id],
          level: 1,
          names: [
            { value: "Mount Lebanon", language: "en", isPreferred: true },
          ],
          primaryName: "Mount Lebanon",
          sourceReferences: [{ source: "manual", sourceId: "service-admin1" }],
        });

        const byId = await findGeographicEntityById(country._id);
        const bySource = await findGeographicEntityBySource(
          "manual",
          "service-country",
        );
        const children = await findGeographicChildren(country._id);
        const searchResults = await searchGeographicEntities({
          query: "Mount Lebanon",
          countryCode: "LB",
        });

        assert.equal(String(byId._id), String(country._id));
        assert.equal(String(bySource._id), String(country._id));
        assert.equal(children.length, 1);
        assert.equal(String(children[0]._id), String(admin1._id));
        assert.equal(searchResults.length, 1);
        assert.equal(String(searchResults[0]._id), String(admin1._id));

        assert.equal(
          (await deactivateGeographicEntity(admin1._id)).isActive,
          false,
        );
        assert.equal(
          (await reactivateGeographicEntity(admin1._id)).isActive,
          true,
        );
      },
    );

    await t.test(
      "Address services create, populate, update, find nearby, and change status",
      async () => {
        await clearGeographicCollections();
        const country = await createGeographicEntity(
          countryPayload("address-service-country"),
        );
        const address = await createAddress({
          country: country._id,
          location: point(),
          addressLine1: "Building 12",
        });

        const populated = await findAddressById(address._id, {
          populate: true,
        });
        assert.equal(populated.country.primaryName, "Lebanon");
        assert.equal(
          (await updateAddress(address._id, { street: "Hamra Street" })).street,
          "Hamra Street",
        );

        const nearby = await findAddressesNearby({
          coordinates: [35.5, 33.9],
          maxDistance: 100,
          limit: 10,
        });
        assert.equal(nearby.length, 1);
        assert.equal(String(nearby[0]._id), String(address._id));

        assert.equal((await deactivateAddress(address._id)).isActive, false);
        assert.equal(
          (
            await findAddressesNearby({
              coordinates: [35.5, 33.9],
              maxDistance: 100,
            })
          ).length,
          0,
        );
        assert.equal((await reactivateAddress(address._id)).isActive, true);
      },
    );

    await t.test(
      "GeoNames importer preserves hierarchy and Arabic names and is idempotent",
      async () => {
        await clearGeographicCollections();
        const dataDirectory = await createGeoNamesFixture();

        try {
          const firstImport = await importLebanonGeographicData({
            dataDirectory,
            batchSize: 1,
          });
          assert.equal(firstImport.country.geonameId, "272103");
          assert.equal(firstImport.stats.populatedPlacesRead, 2);
          assert.equal(firstImport.stats.populatedPlacesImported, 1);
          assert.equal(firstImport.stats.skipped, 1);
          assert.equal(await GeographicEntity.countDocuments({}), 4);

          const country = await GeographicEntity.findOne({
            sourceReferences: {
              $elemMatch: { source: "geonames", sourceId: "272103" },
            },
          });
          const city = await GeographicEntity.findOne({
            sourceReferences: {
              $elemMatch: { source: "geonames", sourceId: "1001" },
            },
          });
          const district = await GeographicEntity.findOne({
            sourceReferences: {
              $elemMatch: { source: "geonames", sourceId: "1234567" },
            },
          });

          assert.ok(country && city && district);
          assert.equal(city.getName("ar"), "حمرا");
          assert.deepEqual(city.location.coordinates, [35.482, 33.895]);
          assert.equal(String(city.parent), String(district._id));
          assert.ok(city.ancestors.some((id) => id.equals(country._id)));

          const indexes = await validateGeographicImportIndexes();
          assert.ok(
            indexes.some(
              (index) =>
                index.name === "unique_geographic_source_reference" &&
                index.unique,
            ),
          );

          await importLebanonGeographicData({ dataDirectory, batchSize: 1 });
          assert.equal(
            await GeographicEntity.countDocuments({}),
            4,
            "Re-import must not create duplicate entities.",
          );
        } finally {
          await fs.rm(dataDirectory, { recursive: true, force: true });
        }
      },
    );

    await t.test(
      "Geographic HTTP API supports health, entity, address, nearby, and error responses",
      async () => {
        await clearGeographicCollections();

        const health = await request(app).get("/api/geographic/health");
        assert.equal(health.status, 200);
        assert.equal(health.body.status, "available");

        const createdCountry = await request(app)
          .post("/api/geographic/entities")
          .send(countryPayload("api-country"));
        assert.equal(createdCountry.status, 201);
        assert.equal(createdCountry.body.success, true);

        const countryId = createdCountry.body.data._id;
        const search = await request(app).get(
          "/api/geographic/entities/search?q=Lebanon&countryCode=LB",
        );
        assert.equal(search.status, 200);
        assert.equal(search.body.count, 1);

        const createdAddress = await request(app)
          .post("/api/geographic/addresses")
          .send({
            country: countryId,
            location: point(),
            addressLine1: "Integration Test Building",
          });
        assert.equal(createdAddress.status, 201);

        const addressId = createdAddress.body.data._id;
        const fetchedAddress = await request(app).get(
          `/api/geographic/addresses/${addressId}`,
        );
        assert.equal(fetchedAddress.status, 200);
        assert.equal(
          fetchedAddress.body.data.addressLine1,
          "Integration Test Building",
        );

        const nearby = await request(app).get(
          "/api/geographic/addresses/nearby?longitude=35.5&latitude=33.9&maxDistance=100",
        );
        assert.equal(nearby.status, 200);
        assert.equal(nearby.body.count, 1);

        const invalidId = await request(app).get(
          "/api/geographic/entities/not-an-object-id",
        );
        assert.equal(invalidId.status, 400);
        assert.equal(invalidId.body.error.code, "INVALID_OBJECT_ID");
      },
    );
  },
);
