import mongoose from "mongoose";
import GeographicEntity from "../../models/geographicEntity/geographicEntity.model.js";

const ENTITY_TYPES = new Set([
  "country",
  "admin1",
  "admin2",
  "admin3",
  "admin4",
  "locality",
  "sublocality",
  "neighborhood",
  "street",
  "natural_feature",
  "landmark",
  "other",
]);

const CATEGORIES = new Set([
  "administrative",
  "populated_place",
  "street",
  "natural",
  "built_environment",
  "other",
]);

const SOURCES = new Set(["geonames", "openstreetmap", "manual"]);
const NAME_SOURCES = SOURCES;

const ADMIN_PARENT = {
  admin1: "country",
  admin2: "admin1",
  admin3: "admin2",
  admin4: "admin3",
};

const MAX_NAMES = 80;
const MAX_SOURCE_REFERENCES = 20;

export class GeographicValidationError extends Error {
  constructor(message, details = []) {
    super(message);
    this.name = "GeographicValidationError";
    this.statusCode = 422;
    this.code = "GEOGRAPHIC_VALIDATION_ERROR";
    this.details = details;
  }
}

const isPlainObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const isObjectId = (value) => mongoose.isValidObjectId(value);

const addError = (errors, field, message) => errors.push({ field, message });

const isFiniteNumber = (value) =>
  typeof value === "number" && Number.isFinite(value);

const normalizeName = (value) =>
  String(value ?? "")
    .normalize("NFKC")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase();

export function validateCoordinates(coordinates) {
  return (
    Array.isArray(coordinates) &&
    coordinates.length === 2 &&
    isFiniteNumber(coordinates[0]) &&
    isFiniteNumber(coordinates[1]) &&
    coordinates[0] >= -180 &&
    coordinates[0] <= 180 &&
    coordinates[1] >= -90 &&
    coordinates[1] <= 90
  );
}

function validateGeoJSONGeometry(geometry, field, errors) {
  if (!isPlainObject(geometry)) {
    addError(errors, field, "Geometry must be a GeoJSON object.");
    return;
  }

  const allowed = new Set([
    "Point",
    "MultiPoint",
    "LineString",
    "MultiLineString",
    "Polygon",
    "MultiPolygon",
    "GeometryCollection",
  ]);

  if (!allowed.has(geometry.type)) {
    addError(errors, `${field}.type`, "Unsupported GeoJSON geometry type.");
    return;
  }

  if (geometry.type === "GeometryCollection") {
    if (!Array.isArray(geometry.geometries)) {
      addError(
        errors,
        `${field}.geometries`,
        "GeometryCollection requires a geometries array.",
      );
      return;
    }

    geometry.geometries.forEach((item, index) =>
      validateGeoJSONGeometry(item, `${field}.geometries.${index}`, errors),
    );

    return;
  }

  const inspect = (node, path) => {
    if (
      Array.isArray(node) &&
      node.length >= 2 &&
      isFiniteNumber(node[0]) &&
      isFiniteNumber(node[1])
    ) {
      if (!validateCoordinates(node.slice(0, 2))) {
        addError(
          errors,
          path,
          "GeoJSON coordinates must be [longitude, latitude] within valid ranges.",
        );
      }

      return;
    }

    if (!Array.isArray(node) || node.length === 0) {
      addError(errors, path, "GeoJSON coordinate arrays must not be empty.");
      return;
    }

    node.forEach((child, index) => inspect(child, `${path}.${index}`));
  };

  inspect(geometry.coordinates, `${field}.coordinates`);
}

export function validateGeographicEntityInput(input, { partial = false } = {}) {
  const errors = [];

  if (!isPlainObject(input)) {
    throw new GeographicValidationError(
      "Geographic entity payload must be an object.",
    );
  }

  const required = (key) => !partial || Object.hasOwn(input, key);

  if (required("entityType") && !ENTITY_TYPES.has(input.entityType)) {
    addError(errors, "entityType", "Unsupported geographic entity type.");
  }

  if (required("category") && !CATEGORIES.has(input.category)) {
    addError(errors, "category", "Unsupported geographic category.");
  }

  if (required("primaryName")) {
    if (typeof input.primaryName !== "string" || !input.primaryName.trim()) {
      addError(errors, "primaryName", "A non-empty primary name is required.");
    } else if (input.primaryName.trim().length > 200) {
      addError(
        errors,
        "primaryName",
        "Primary name cannot exceed 200 characters.",
      );
    }
  }

  if (
    required("normalizedName") &&
    (typeof input.normalizedName !== "string" ||
      !input.normalizedName.trim() ||
      input.normalizedName.length > 220)
  ) {
    addError(
      errors,
      "normalizedName",
      "A normalized name of at most 220 characters is required.",
    );
  } else if (
    typeof input.primaryName === "string" &&
    typeof input.normalizedName === "string" &&
    normalizeName(input.primaryName) !== input.normalizedName
  ) {
    addError(
      errors,
      "normalizedName",
      "Normalized name must match the normalized primaryName value.",
    );
  }

  if (required("names")) {
    if (
      !Array.isArray(input.names) ||
      input.names.length === 0 ||
      input.names.length > MAX_NAMES
    ) {
      addError(
        errors,
        "names",
        `Names must contain between 1 and ${MAX_NAMES} entries.`,
      );
    } else {
      const hasPrimaryName = input.names.some(
        (name) =>
          typeof name?.value === "string" &&
          normalizeName(name.value) === normalizeName(input.primaryName),
      );

      if (typeof input.primaryName === "string" && !hasPrimaryName) {
        addError(
          errors,
          "names",
          "The names array must include the primary name.",
        );
      }

      input.names.forEach((name, index) => {
        if (
          !isPlainObject(name) ||
          typeof name.value !== "string" ||
          !name.value.trim() ||
          name.value.length > 200
        ) {
          addError(
            errors,
            `names.${index}.value`,
            "Each name requires a non-empty value of at most 200 characters.",
          );
        }

        if (
          name?.language != null &&
          (typeof name.language !== "string" || name.language.length > 12)
        ) {
          addError(
            errors,
            `names.${index}.language`,
            "Language must be a string of at most 12 characters.",
          );
        }

        if (name?.source != null && !NAME_SOURCES.has(name.source)) {
          addError(errors, `names.${index}.source`, "Unsupported name source.");
        }
      });
    }
  }

  if (
    required("countryCode") &&
    input.countryCode != null &&
    !/^[A-Z]{2}$/.test(String(input.countryCode).toUpperCase())
  ) {
    addError(
      errors,
      "countryCode",
      "Country code must be a two-letter ISO code.",
    );
  }

  if (input.parent != null && !isObjectId(input.parent)) {
    addError(errors, "parent", "Parent must be a valid MongoDB ObjectId.");
  }

  if (input.ancestors != null) {
    if (
      !Array.isArray(input.ancestors) ||
      input.ancestors.some((id) => !isObjectId(id))
    ) {
      addError(
        errors,
        "ancestors",
        "Ancestors must be an array of valid MongoDB ObjectIds.",
      );
    }
  }

  if (
    input.level != null &&
    (!Number.isInteger(input.level) || input.level < 0 || input.level > 10)
  ) {
    addError(errors, "level", "Level must be an integer between 0 and 10.");
  }

  if (input.sourceReferences != null) {
    if (
      !Array.isArray(input.sourceReferences) ||
      input.sourceReferences.length > MAX_SOURCE_REFERENCES
    ) {
      addError(
        errors,
        "sourceReferences",
        `Source references must be an array with at most ${MAX_SOURCE_REFERENCES} entries.`,
      );
    } else {
      const seen = new Set();

      input.sourceReferences.forEach((reference, index) => {
        if (
          !isPlainObject(reference) ||
          !SOURCES.has(reference.source) ||
          reference.sourceId == null ||
          !String(reference.sourceId).trim()
        ) {
          addError(
            errors,
            `sourceReferences.${index}`,
            "Each source reference requires a supported source and a non-empty sourceId.",
          );
          return;
        }

        const key = `${reference.source}:${String(reference.sourceId).trim()}`;

        if (seen.has(key)) {
          addError(
            errors,
            `sourceReferences.${index}`,
            "Duplicate source and sourceId pair in the same entity.",
          );
        }

        seen.add(key);
      });
    }
  }

  if (input.location != null) {
    if (
      !isPlainObject(input.location) ||
      input.location.type !== "Point" ||
      !validateCoordinates(input.location.coordinates)
    ) {
      addError(
        errors,
        "location",
        "Location must be a GeoJSON Point with valid [longitude, latitude] coordinates.",
      );
    }
  }

  if (input.geometry != null) {
    validateGeoJSONGeometry(input.geometry, "geometry", errors);
  }

  if (
    input.population != null &&
    (!isFiniteNumber(input.population) || input.population < 0)
  ) {
    addError(
      errors,
      "population",
      "Population must be a non-negative finite number.",
    );
  }

  if (input.elevation != null && !isFiniteNumber(input.elevation)) {
    addError(errors, "elevation", "Elevation must be a finite number.");
  }

  if (errors.length) {
    throw new GeographicValidationError(
      "Geographic entity validation failed.",
      errors,
    );
  }

  return true;
}

const allowedParentTypes = (entityType) => {
  if (ADMIN_PARENT[entityType]) {
    return [ADMIN_PARENT[entityType]];
  }

  if (entityType === "country") {
    return [];
  }

  return [
    "country",
    "admin1",
    "admin2",
    "admin3",
    "admin4",
    "locality",
    "sublocality",
  ];
};

export async function validateGeographicHierarchy(
  input,
  { Model = GeographicEntity, currentId = null } = {},
) {
  validateGeographicEntityInput(input, { partial: false });

  const errors = [];
  const entityType = input.entityType;
  const parentId = input.parent ?? null;

  // First: validate hierarchy rules that do not require database access.
  if (entityType === "country") {
    if (parentId) {
      addError(errors, "parent", "A country cannot have a parent entity.");
    }

    if (Array.isArray(input.ancestors) && input.ancestors.length) {
      addError(errors, "ancestors", "A country cannot have ancestors.");
    }

    if (input.level != null && input.level !== 0) {
      addError(errors, "level", "Country level must be 0.");
    }
  } else if (!parentId) {
    addError(
      errors,
      "parent",
      "A non-country geographic entity must have a parent.",
    );
  }

  if (parentId && currentId && String(parentId) === String(currentId)) {
    addError(errors, "parent", "An entity cannot be its own parent.");
  }

  // Reject local hierarchy errors before querying MongoDB.
  if (errors.length) {
    throw new GeographicValidationError(
      "Geographic hierarchy validation failed.",
      errors,
    );
  }

  // Second: database-dependent parent validation.
  if (parentId) {
    const parent = await Model.findById(parentId)
      .select("_id entityType countryCode parent ancestors level")
      .lean();

    if (!parent) {
      addError(errors, "parent", "Parent geographic entity was not found.");
    } else {
      const allowed = allowedParentTypes(entityType);

      if (!allowed.includes(parent.entityType)) {
        addError(
          errors,
          "parent",
          `A ${entityType} cannot have a ${parent.entityType} parent.`,
        );
      }

      if (
        input.countryCode &&
        parent.countryCode &&
        input.countryCode.toUpperCase() !== parent.countryCode.toUpperCase()
      ) {
        addError(
          errors,
          "countryCode",
          "Entity and parent must belong to the same country.",
        );
      }

      const expectedAncestors = [...(parent.ancestors ?? []), parent._id].map(
        String,
      );

      const actualAncestors = (input.ancestors ?? []).map(String);

      if (
        expectedAncestors.length !== actualAncestors.length ||
        expectedAncestors.some((id, index) => id !== actualAncestors[index])
      ) {
        addError(
          errors,
          "ancestors",
          "Ancestors must exactly match the parent entity ancestry.",
        );
      }

      if (input.level != null && input.level !== expectedAncestors.length) {
        addError(
          errors,
          "level",
          `Level must equal ${expectedAncestors.length} based on the parent hierarchy.`,
        );
      }

      if (
        currentId &&
        (parent.ancestors ?? []).some((id) => String(id) === String(currentId))
      ) {
        addError(
          errors,
          "parent",
          "Moving this entity under the selected parent would create a hierarchy cycle.",
        );
      }
    }
  }

  if (errors.length) {
    throw new GeographicValidationError(
      "Geographic hierarchy validation failed.",
      errors,
    );
  }

  return true;
}

export function validateAddressInput(input, { partial = false } = {}) {
  const errors = [];

  if (!isPlainObject(input)) {
    throw new GeographicValidationError("Address payload must be an object.");
  }

  const required = (key) => !partial || Object.hasOwn(input, key);

  if (required("country") && !isObjectId(input.country)) {
    addError(errors, "country", "A valid country ObjectId is required.");
  }

  for (const field of [
    "administrativeArea",
    "district",
    "locality",
    "neighborhood",
    "createdBy",
  ]) {
    if (input[field] != null && !isObjectId(input[field])) {
      addError(errors, field, `${field} must be a valid MongoDB ObjectId.`);
    }
  }

  const limits = {
    street: 200,
    building: 100,
    floor: 30,
    unit: 30,
    addressLine1: 250,
    addressLine2: 250,
    postalCode: 20,
    landmark: 200,
    formattedAddress: 500,
  };

  for (const [field, max] of Object.entries(limits)) {
    if (
      input[field] != null &&
      (typeof input[field] !== "string" || input[field].length > max)
    ) {
      addError(
        errors,
        field,
        `${field} must be a string of at most ${max} characters.`,
      );
    }
  }

  if (required("location") || input.location != null) {
    if (
      !isPlainObject(input.location) ||
      input.location.type !== "Point" ||
      !validateCoordinates(input.location.coordinates)
    ) {
      addError(
        errors,
        "location",
        "Address location must be a GeoJSON Point with valid [longitude, latitude] coordinates.",
      );
    }
  }

  if (errors.length) {
    throw new GeographicValidationError("Address validation failed.", errors);
  }

  return true;
}

export async function validateAddressGeography(
  input,
  { Model = GeographicEntity } = {},
) {
  validateAddressInput(input, { partial: false });

  const errors = [];

  const fields = [
    "country",
    "administrativeArea",
    "district",
    "locality",
    "neighborhood",
  ];

  const ids = [
    ...new Set(
      fields
        .map((field) => input[field])
        .filter(Boolean)
        .map(String),
    ),
  ];

  const entities = await Model.find({
    _id: { $in: ids },
  })
    .select("_id entityType countryCode parent ancestors")
    .lean();

  const byId = new Map(entities.map((entity) => [String(entity._id), entity]));

  const expectedTypes = {
    country: "country",
    administrativeArea: "admin1",
    district: "admin2",
    locality: ["locality", "sublocality"],
    neighborhood: ["neighborhood", "locality", "sublocality"],
  };

  for (const field of fields) {
    if (!input[field]) continue;

    const entity = byId.get(String(input[field]));

    if (!entity) {
      addError(errors, field, "Referenced geographic entity was not found.");
      continue;
    }

    const expected = expectedTypes[field];

    if (
      Array.isArray(expected)
        ? !expected.includes(entity.entityType)
        : entity.entityType !== expected
    ) {
      addError(
        errors,
        field,
        `Referenced entity must have type ${
          Array.isArray(expected) ? expected.join(" or ") : expected
        }.`,
      );
    }

    if (field !== "country" && byId.has(String(input.country))) {
      const countryId = String(input.country);
      const ancestry = (entity.ancestors ?? []).map(String);

      if (String(entity._id) !== countryId && !ancestry.includes(countryId)) {
        addError(
          errors,
          field,
          "All address geographic references must belong to the selected country.",
        );
      }
    }
  }

  const ordered = [
    "country",
    "administrativeArea",
    "district",
    "locality",
    "neighborhood",
  ];

  let previous = null;

  for (const field of ordered) {
    const id = input[field];

    if (!id) continue;

    const entity = byId.get(String(id));

    if (!entity) continue;

    if (previous && String(entity._id) !== String(previous._id)) {
      const ancestors = (entity.ancestors ?? []).map(String);

      if (
        String(entity.parent) !== String(previous._id) &&
        !ancestors.includes(String(previous._id))
      ) {
        addError(
          errors,
          field,
          `${field} must be geographically nested under the preceding address level.`,
        );
      }
    }

    previous = entity;
  }

  if (errors.length) {
    throw new GeographicValidationError(
      "Address geographic relationship validation failed.",
      errors,
    );
  }

  return true;
}

export default {
  validateCoordinates,
  validateGeographicEntityInput,
  validateGeographicHierarchy,
  validateAddressInput,
  validateAddressGeography,
};
