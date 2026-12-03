# Geographic Integration Tests

These tests exercise the geographic models and services, the GeoNames importer, and the Express HTTP API against a real MongoDB server.

## Safety and isolation

- The test runner requires `MONGODB_TEST_URI`.
- The database name in that URI must contain a distinct `test` segment, such as `propix_test`.
- The suite creates a unique temporary database name for each run by adding the process ID and a random suffix.
- Only that unique temporary database is dropped after the test run. The database named in the URI is not modified or dropped.
- The suite does not read `MONGODB_URI`, `Database_URI`, or application credentials.

## Run on PowerShell

For a local MongoDB server:

```powershell
$env:MONGODB_TEST_URI = "mongodb://127.0.0.1:27017/propix_test"
npm run test:integration
```

For MongoDB Atlas, use a dedicated URI whose database path is named with a `test` segment. Do not commit credentials or paste them into source files.

## What is covered

1. GeographicEntity service creation, lookup by ID and source, child lookup, search, deactivation, and reactivation.
2. Address creation, population, update, geospatial nearby search, deactivation, and reactivation.
3. GeoNames fixture import, administrative hierarchy, Arabic alternate names, unique source index, and idempotent re-import.
4. HTTP health, geographic entity creation/search, address creation/read, nearby search, and invalid-ID error status.

The importer test uses small temporary fixture files. It does not parse or test the OpenStreetMap PBF file.
