# Geographic Data Importer

Imports Lebanon's GeoNames country, administrative divisions, and populated places into `GeographicEntity`.

## Input files

Pass the directory containing these extracted files:

- `countryInfo.txt`
- `admin1CodesASCII.txt`
- `admin2Codes.txt`
- `LB.txt`

The importer does not extract ZIP files itself and does not parse the OpenStreetMap PBF file. Extract the supplied `geographic.zip` first. On Windows PowerShell, for example:

```powershell
Expand-Archive -Path .\data\geographic\geographic.zip -DestinationPath .\data\geographic\geonames -Force
```

## Run

The CLI expects `MONGODB_URI` in the environment (or in the project's `.env` file, loaded by `dotenv/config`). Run it from the project root:

```powershell
node src/modules/dataImport/geographic/geographicDataImporter.cli.js .\data\geographic\geonames
```

If the existing project database configuration uses a different environment variable name, provide `MONGODB_URI` for this CLI invocation or adapt the CLI to reuse the project's database connection module. The importer itself accepts an already-connected Mongoose connection.

## Programmatic use

```js
import mongoose from 'mongoose';
import { importLebanonGeographicData } from './src/modules/dataImport/geographic/geographicDataImporter.js';

await mongoose.connect(process.env.MONGODB_URI);

try {
  const result = await importLebanonGeographicData({
    dataDirectory: './data/geographic/geonames',
    batchSize: 500,
    onProgress: ({ stage, stats }) => console.log(stage, stats),
  });
  console.log(result);
} finally {
  await mongoose.disconnect();
}
```

## Import behavior

- Uses GeoNames IDs as stable source identifiers.
- Upserts by the `(source, sourceId)` reference; it does not delete records absent from a later source file.
- Refreshes the imported source fields and names on subsequent runs.
- Stores source type, source URL, feature metadata, population, elevation, timezone, and valid point coordinates when available.
- Infers Arabic alternate-name language from Arabic script. Other alternate names are retained without guessing their language.
- Maps populated places to an admin2 only when both source codes resolve. If the source admin2 code is absent or unresolved, it falls back to the known admin1, then country.
- Preserves unmatched admin codes in metadata for later reconciliation.
- Skips non-populated-place GeoNames features in `LB.txt`; these can be imported in a later feature-specific stage if required.
- Is safe to rerun for the same source identifiers. It is an upsert, not a destructive synchronization.

## Important limitations

1. The importer does not create missing district relationships by geographic proximity or name similarity.
2. GeoNames alternate names do not provide a complete reliable language label in this flat export; only Arabic script is labeled `ar`.
3. The importer has not parsed `lebanon-261128.osm.pbf`. OSM boundary enrichment and geometry import are a separate stage.
4. This implementation has passed JavaScript syntax checks. It still requires integration testing against the project's actual MongoDB/Mongoose versions and data before production use.
5. The schema's unique multikey source-reference index must be successfully created. `GeographicEntity.init()` is called before import so index initialization errors surface before records are processed.
