import type { Address, AddressListResponse, CreateAddressRequest } from '@twiggy-genie/shared';
import type { AddressRepository } from '../repositories/address.repository.js';

export interface AddressService {
  listAddresses(userId: string): Promise<AddressListResponse>;
  createAddress(userId: string, input: CreateAddressRequest): Promise<Address>;
}

export function createAddressService(addressRepository: AddressRepository): AddressService {
  return {
    async listAddresses(userId: string): Promise<AddressListResponse> {
      const items = await addressRepository.listByUserId(userId);
      return { items, totalItems: items.length };
    },

    async createAddress(userId: string, input: CreateAddressRequest): Promise<Address> {
      return addressRepository.createForUser(userId, input);
    },
  };
}
