import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import mongoose from 'mongoose';
import GeographicEntity from '../../models/geographicEntity/geographicEntity.model.js';
import { normalizeGeographicName } from '../../models/geographicEntity/geographicEntity.service.js';

const SOURCE = 'geonames';
const COUNTRY_CODE = 'LB';
const IMPORTED_AT = () => new Date();
const DEFAULT_BATCH_SIZE = 500;

const isArabic = (value) => /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/u.test(value);
const clean = (value) => String(value ?? '').trim();
const toNumber = (value) => {
  if (value === '' || value == null) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};
const sourceReference = (sourceId, sourceType) => ({
  source: SOURCE,
  sourceId: String(sourceId),
  sourceType: sourceType ?? null,
  sourceUrl: `https://www.geonames.org/${sourceId}`,
  importedAt: IMPORTED_AT(),
});

function makeNames(primaryName, alternateNames = []) {
  const values = new Map();
  const add = (value, language = null, isPreferred = false) => {
    const trimmed = clean(value);
    if (!trimmed) return;
    const key = `${language ?? ''}:${normalizeGeographicName(trimmed)}`;
    if (!values.has(key)) {
      values.set(key, {
        value: trimmed,
        language,
        normalizedValue: normalizeGeographicName(trimmed),
        isPreferred,
        source: SOURCE,
      });
    }
  };

  add(primaryName, null, true);
  for (const value of alternateNames) add(value, isArabic(value) ? 'ar' : null, false);
  return [...values.values()].slice(0, 40);
}

async function* readTsv(filePath) {
  const input = fs.createReadStream(filePath, { encoding: 'utf8' });
  const lines = readline.createInterface({ input, crlfDelay: Infinity });
  for await (const line of lines) {
    if (!line || line.startsWith('#')) continue;
    yield line.split('\t');
  }
}

function requireFile(directory, filename) {
  const filePath = path.resolve(directory, filename);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Required GeoNames file not found: ${filePath}`);
  }
  return filePath;
}

async function findLebanonCountry(countryInfoPath) {
  for await (const columns of readTsv(countryInfoPath)) {
    if (columns[0]?.toUpperCase() !== COUNTRY_CODE) continue;
    const geonameId = clean(columns[16]);
    if (!geonameId) throw new Error('Lebanon countryInfo row has no GeoNames ID.');
    return {
      geonameId,
      name: clean(columns[4]) || 'Lebanon',
      isoCode: COUNTRY_CODE,
    };
  }
  throw new Error('Lebanon (LB) was not found in countryInfo.txt.');
}

async function flushOperations(operations, stats) {
  if (!operations.length) return;
  try {
    const result = await GeographicEntity.bulkWrite(operations, { ordered: false });
    stats.inserted += result.upsertedCount ?? 0;
    stats.updated += result.modifiedCount ?? 0;
    stats.matched += result.matchedCount ?? 0;
  } catch (error) {
    // A concurrent import may win the unique source-reference index race.
    if (error.code !== 11000) throw error;
    for (const operation of operations) {
      const { filter, update } = operation.updateOne;
      await GeographicEntity.updateOne(filter, update, { runValidators: true });
    }
    stats.retriedAfterDuplicateKey += 1;
  }
  operations.length = 0;
}

function entityUpsert(entity) {
  const reference = entity.sourceReferences[0];
  const filter = {
    sourceReferences: {
      $elemMatch: { source: reference.source, sourceId: reference.sourceId },
    },
  };
  const { sourceReferences, ...fields } = entity;
  return {
    updateOne: {
      filter,
      update: {
        $set: fields,
        $setOnInsert: { sourceReferences: [reference] },
      },
      upsert: true,
    },
  };
}

function makeEntity({
  entityType,
  category,
  name,
  sourceId,
  sourceType,
  countryCode = COUNTRY_CODE,
  parent = null,
  ancestors = [],
  level,
  featureClass = null,
  featureCode = null,
  population = null,
  elevation = null,
  timezone = null,
  latitude = null,
  longitude = null,
  alternateNames = [],
  metadata = undefined,
}) {
  const primaryName = clean(name);
  if (!primaryName || !sourceId) return null;
  const entity = {
    entityType,
    category,
    countryCode,
    parent,
    ancestors,
    level,
    names: makeNames(primaryName, alternateNames),
    primaryName,
    normalizedName: normalizeGeographicName(primaryName),
    sourceReferences: [sourceReference(sourceId, sourceType)],
    featureClass,
    featureCode,
    population,
    elevation,
    timezone,
    isActive: true,
    isVerified: false,
  };
  if (latitude != null && longitude != null && latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180) {
    entity.location = { type: 'Point', coordinates: [longitude, latitude] };
  }
  if (metadata) entity.metadata = metadata;
  return entity;
}

async function upsertOne(entity, stats) {
  const operation = entityUpsert(entity);
  try {
    const result = await GeographicEntity.bulkWrite([operation], { ordered: true });
    if (result.upsertedCount) stats.inserted += result.upsertedCount;
    else if (result.modifiedCount) stats.updated += result.modifiedCount;
    else stats.matched += result.matchedCount ?? 0;
  } catch (error) {
    if (error.code !== 11000) throw error;
    const reference = entity.sourceReferences[0];
    await GeographicEntity.updateOne(
      { sourceReferences: { $elemMatch: { source: reference.source, sourceId: reference.sourceId } } },
      { $set: Object.fromEntries(Object.entries(entity).filter(([key]) => key !== 'sourceReferences')) },
      { runValidators: true },
    );
    stats.retriedAfterDuplicateKey += 1;
  }
}

async function loadAdmin1(admin1Path, countryId, stats) {
  const byCode = new Map();
  for await (const columns of readTsv(admin1Path)) {
    const [code, name, asciiName, geonameId] = columns;
    if (!code?.startsWith(`${COUNTRY_CODE}.`) || !geonameId) continue;
    const entity = makeEntity({
      entityType: 'admin1', category: 'administrative', name: clean(name) || clean(asciiName),
      sourceId: geonameId, sourceType: 'admin1', parent: countryId, ancestors: [countryId], level: 1,
      metadata: { adminCode: code, asciiName: clean(asciiName) },
    });
    if (!entity) continue;
    await upsertOne(entity, stats);
    const saved = await GeographicEntity.findOne({
      sourceReferences: { $elemMatch: { source: SOURCE, sourceId: String(geonameId) } },
    }).select('_id');
    if (saved) byCode.set(code, saved._id);
  }
  return byCode;
}

async function loadAdmin2(admin2Path, admin1ByCode, stats) {
  const byCode = new Map();
  for await (const columns of readTsv(admin2Path)) {
    const [code, name, asciiName, geonameId] = columns;
    if (!code?.startsWith(`${COUNTRY_CODE}.`) || !geonameId) continue;
    const parts = code.split('.');
    const admin1Code = parts.length >= 3 ? `${parts[0]}.${parts[1]}` : null;
    const parent = admin1ByCode.get(admin1Code);
    if (!parent) continue;
    const parentEntity = await GeographicEntity.findById(parent).select('ancestors');
    const ancestors = parentEntity ? [...parentEntity.ancestors, parent] : [parent];
    const entity = makeEntity({
      entityType: 'admin2', category: 'administrative', name: clean(name) || clean(asciiName),
      sourceId: geonameId, sourceType: 'admin2', parent, ancestors, level: 2,
      metadata: { adminCode: code, asciiName: clean(asciiName) },
    });
    if (!entity) continue;
    await upsertOne(entity, stats);
    const saved = await GeographicEntity.findOne({
      sourceReferences: { $elemMatch: { source: SOURCE, sourceId: String(geonameId) } },
    }).select('_id');
    if (saved) byCode.set(code, saved._id);
  }
  return byCode;
}

function mapPopulatedPlace(columns, countryId, admin1ByCode, admin2ByCode) {
  const [geonameId, name, asciiName, alternateNames, latitude, longitude, featureClass, featureCode,
    countryCode, , admin1Code, admin2Code, , , population, elevation, , timezone] = columns;
  if (countryCode?.toUpperCase() !== COUNTRY_CODE || featureClass !== 'P') return null;
  const populatedCodes = new Set(['PPL', 'PPLA', 'PPLA2', 'PPLA3', 'PPLA4', 'PPLC', 'PPLF', 'PPLG', 'PPLL', 'PPLQ', 'PPLR', 'PPLS', 'PPLW', 'PPLX']);
  if (!populatedCodes.has(featureCode)) return null;

  const admin1Key = admin1Code && admin1Code !== '00' ? `${COUNTRY_CODE}.${admin1Code}` : null;
  const admin1Id = admin1Key ? admin1ByCode.get(admin1Key) : null;
  const admin2Key = admin1Code && admin2Code ? `${COUNTRY_CODE}.${admin1Code}.${admin2Code}` : null;
  const admin2Id = admin2Key ? admin2ByCode.get(admin2Key) : null;
  const parent = admin2Id || admin1Id || countryId;
  const ancestors = parent.equals(countryId)
    ? [countryId]
    : admin2Id
      ? [countryId, admin1Id, admin2Id].filter(Boolean)
      : [countryId, admin1Id].filter(Boolean);

  return makeEntity({
    entityType: featureCode === 'PPLX' ? 'sublocality' : 'locality',
    category: 'populated_place',
    name,
    sourceId: geonameId,
    sourceType: featureCode,
    parent,
    ancestors,
    level: ancestors.length,
    featureClass,
    featureCode,
    population: toNumber(population),
    elevation: toNumber(elevation),
    timezone: clean(timezone) || null,
    latitude: toNumber(latitude),
    longitude: toNumber(longitude),
    alternateNames: clean(alternateNames).split(',').filter(Boolean),
    metadata: {
      asciiName: clean(asciiName),
      admin1Code: clean(admin1Code) || null,
      admin2Code: clean(admin2Code) || null,
      admin2LinkStatus: admin2Code ? (admin2Id ? 'matched' : 'unmatched') : 'not_provided',
    },
  });
}

export async function importLebanonGeographicData({
  dataDirectory,
  batchSize = DEFAULT_BATCH_SIZE,
  onProgress = () => {},
} = {}) {
  if (!dataDirectory) throw new Error('dataDirectory is required (the extracted GeoNames directory).');
  const files = {
    countryInfo: requireFile(dataDirectory, 'countryInfo.txt'),
    admin1: requireFile(dataDirectory, 'admin1CodesASCII.txt'),
    admin2: requireFile(dataDirectory, 'admin2Codes.txt'),
    lebanon: requireFile(dataDirectory, 'LB.txt'),
  };
  const normalizedBatchSize = Math.max(1, Math.floor(Number(batchSize) || DEFAULT_BATCH_SIZE));
  await GeographicEntity.init();

  const stats = {
    inserted: 0, updated: 0, matched: 0, skipped: 0,
    populatedPlacesRead: 0, populatedPlacesImported: 0,
    retriedAfterDuplicateKey: 0,
  };

  const country = await findLebanonCountry(files.countryInfo);
  await upsertOne(makeEntity({
    entityType: 'country', category: 'administrative', name: country.name,
    sourceId: country.geonameId, sourceType: 'country', countryCode: COUNTRY_CODE,
    parent: null, ancestors: [], level: 0,
    metadata: { isoCode: COUNTRY_CODE },
  }), stats);
  const savedCountry = await GeographicEntity.findOne({
    sourceReferences: { $elemMatch: { source: SOURCE, sourceId: country.geonameId } },
  }).select('_id');
  if (!savedCountry) throw new Error('Failed to resolve the imported Lebanon country entity.');

  onProgress({ stage: 'admin1', stats });
  const admin1ByCode = await loadAdmin1(files.admin1, savedCountry._id, stats);
  onProgress({ stage: 'admin2', stats });
  const admin2ByCode = await loadAdmin2(files.admin2, admin1ByCode, stats);

  onProgress({ stage: 'populated_places', stats });
  let operations = [];
  for await (const columns of readTsv(files.lebanon)) {
    stats.populatedPlacesRead += 1;
    const entity = mapPopulatedPlace(columns, savedCountry._id, admin1ByCode, admin2ByCode);
    if (!entity) {
      stats.skipped += 1;
      continue;
    }
    operations.push(entityUpsert(entity));
    stats.populatedPlacesImported += 1;
    if (operations.length >= normalizedBatchSize) {
      await flushOperations(operations, stats);
      onProgress({ stage: 'populated_places', stats });
    }
  }
  await flushOperations(operations, stats);
  onProgress({ stage: 'completed', stats });
  return { country: { geonameId: country.geonameId, name: country.name }, stats };
}

export async function validateGeographicImportIndexes() {
  const indexes = await GeographicEntity.collection.indexes();
  const sourceIndex = indexes.find((index) => index.name === 'unique_geographic_source_reference');
  if (!sourceIndex || !sourceIndex.unique) {
    throw new Error('The unique_geographic_source_reference index is missing or is not unique.');
  }
  return indexes;
}
