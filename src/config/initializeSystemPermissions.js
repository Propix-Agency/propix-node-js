/*
initializeSystemPermissions.js: مسؤول عن تهيئة صلاحيات النظام.
*/

import Permission from "../modules/models/personas/staff/permission.model.js";
import { SYSTEM_PERMISSIONS } from "../modules/models/personas/staff/systemPermissions.js";

const isDuplicateKeyError = (error) => error?.code === 11000;

const initializeSystemPermissions = async (
  definitions = SYSTEM_PERMISSIONS,
) => {
  const result = {
    created: [],
    existing: [],
  };

  for (const definition of definitions) {
    let permission = await Permission.findOne({
      permission_key: definition.permission_key,
    });

    if (permission) {
      result.existing.push(permission.permission_key);
      continue;
    }

    try {
      permission = await Permission.create(definition);

      result.created.push(permission.permission_key);
    } catch (error) {
      // Handle concurrent initialization safely.
      if (!isDuplicateKeyError(error)) {
        throw error;
      }

      permission = await Permission.findOne({
        permission_key: definition.permission_key,
      });

      if (!permission) {
        throw error;
      }

      result.existing.push(permission.permission_key);
    }
  }

  console.info(
    `System permissions initialized: ${result.created.length} created, ${result.existing.length} already existing.`,
  );

  return result;
};

export default initializeSystemPermissions;
