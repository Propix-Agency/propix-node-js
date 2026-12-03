# Geographic Validation Layer

This module provides payload-level and database-aware validation for `GeographicEntity` and `Address`.

## Files

- `geographicValidation.js`: synchronous shape checks, GeoJSON validation, source-reference uniqueness inside a payload, hierarchy checks, and address reference consistency.
- `geographicValidation.service.js`: service-level entry points for create/update workflows.

## Usage

```js
import {
  validateNewGeographicEntity,
  validateGeographicEntityUpdate,
  validateNewAddress,
  validateAddressUpdate,
} from '../validations/geographic/geographicValidation.service.js';

await validateNewGeographicEntity(payload);
await validateNewAddress(addressPayload);
```

Call the relevant validator before persisting a new or updated document. These functions do not save data themselves.

## Hierarchy rules

- A country has no parent, no ancestors, and level `0`.
- `admin1` must be parented by a country.
- `admin2` must be parented by `admin1`.
- `admin3` must be parented by `admin2`.
- `admin4` must be parented by `admin3`.
- Populated places and other non-administrative entities may be nested under a supported administrative or populated-place parent.
- `ancestors` must exactly equal the parent's ancestors followed by the parent ID.
- The entity's `level` must equal the number of expected ancestors when supplied.

## Address rules

- `country` is required and must reference a country entity.
- `administrativeArea`, `district`, `locality`, and `neighborhood` are optional, but when supplied they must reference compatible entity types.
- Every selected entity must belong to the selected country.
- More specific address levels must be nested beneath preceding levels.
- Coordinates must be a GeoJSON Point with `[longitude, latitude]` ordering.

## Important integration notes

1. The validators query MongoDB; establish the Mongoose connection before using service-level validators.
2. They do not replace schema validation. Keep Mongoose validators enabled on writes (`runValidators: true` for update operations).
3. For updates, pass only the intended changed fields. The service merges them with the persisted document before validation.
4. The hierarchy validation expects complete `entityType`, `category`, `primaryName`, `normalizedName`, and `names` data, plus the complete parent/ancestor relationship.
5. The current model permits multiple entity types under a populated-place hierarchy. Tighten these rules only after the product's geographic taxonomy is finalized.
6. These checks are not a substitute for a transaction when multiple related documents are changed together.
