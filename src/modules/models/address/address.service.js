import Address from './address.model.js';

export const createAddress = (data) => Address.create(data);

export const findAddressById = (id) => {
  return Address.findById(id).populate([
    { path: 'country' },
    { path: 'administrativeArea' },
    { path: 'district' },
    { path: 'locality' },
    { path: 'neighborhood' },
  ]);
};

export const updateAddress = (id, updates) =>
  Address.findByIdAndUpdate(
    id,
    { $set: updates },
    { returnDocument: 'after', runValidators: true },
  );

export const findAddressesNearby = ({ coordinates, maxDistance, limit } = {}) =>
  Address.findNearby({ coordinates, maxDistance, limit });

export const deactivateAddress = (id) =>
  Address.findByIdAndUpdate(
    id,
    { isActive: false },
    { returnDocument: 'after', runValidators: true },
  );

export const reactivateAddress = (id) =>
  Address.findByIdAndUpdate(
    id,
    { isActive: true },
    { returnDocument: 'after', runValidators: true },
  );
