import GeographicEntity from "./geographicEntity.model.js";

const normalizeName = (value) =>
  String(value ?? "")
    .normalize("NFKC")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase();

export const createGeographicEntity = async (payload, options = {}) => {
  const normalizedName = normalizeName(payload.primaryName);
  return GeographicEntity.create(
    [{ ...payload, normalizedName }],
    options.session ? { session: options.session } : undefined,
  ).then(([entity]) => entity);
};

export const findGeographicEntityById = (id, options = {}) => {
  const query = GeographicEntity.findById(id);
  if (options.populateParent) query.populate("parent");
  if (options.populateAncestors) query.populate("ancestors");
  return query;
};

export const findGeographicEntityBySource = (source, sourceId) =>
  GeographicEntity.findBySource(source, sourceId);

export const findGeographicChildren = (parentId, options = {}) =>
  GeographicEntity.findChildren(parentId, options);

export const searchGeographicEntities = ({
  query,
  countryCode = "LB",
  entityTypes,
  category,
  limit = 20,
} = {}) => {
  const filter = { isActive: true };
  if (countryCode) filter.countryCode = countryCode.toUpperCase();
  if (entityTypes?.length) filter.entityType = { $in: entityTypes };
  if (category) filter.category = category;
  if (query?.trim()) {
    const escaped = query.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [
      { primaryName: { $regex: escaped, $options: "i" } },
      { "names.value": { $regex: escaped, $options: "i" } },
    ];
  }
  return GeographicEntity.find(filter)
    .limit(Math.min(Math.max(Number(limit) || 20, 1), 100))
    .sort({ isVerified: -1, normalizedName: 1 });
};

export const addGeographicSourceReference = async (entityId, reference) =>
  GeographicEntity.findByIdAndUpdate(
    entityId,
    {
      $addToSet: {
        sourceReferences: {
          source: reference.source,
          sourceId: String(reference.sourceId),
          sourceType: reference.sourceType ?? null,
          sourceUrl: reference.sourceUrl ?? null,
          importedAt: reference.importedAt ?? new Date(),
        },
      },
    },
    { returnDocument: "after", runValidators: true },
  );

export const deactivateGeographicEntity = (id) =>
  GeographicEntity.findByIdAndUpdate(
    id,
    { isActive: false },
    { returnDocument: "after", runValidators: true },
  );

export const reactivateGeographicEntity = (id) =>
  GeographicEntity.findByIdAndUpdate(
    id,
    { isActive: true },
    { returnDocument: "after", runValidators: true },
  );

export const normalizeGeographicName = normalizeName;
