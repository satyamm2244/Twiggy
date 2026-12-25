import type { Response } from 'express';
import {
  HTTP_STATUS,
  UnauthorizedError,
  createAddressRequestSchema,
  type Address,
  type AddressListResponse,
} from '@twiggy-genie/shared';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import type { AddressService } from '../services/address.service.js';

export function createAddressController(addressService: AddressService) {
  return {
    async listAddresses(
      req: AuthenticatedRequest,
      res: Response<AddressListResponse>,
    ): Promise<void> {
      if (!req.auth) {
        throw new UnauthorizedError('Authentication required');
      }
      const result = await addressService.listAddresses(req.auth.userId);
      res.status(HTTP_STATUS.OK).json(result);
    },

    async createAddress(req: AuthenticatedRequest, res: Response<Address>): Promise<void> {
      if (!req.auth) {
        throw new UnauthorizedError('Authentication required');
      }
      const input = createAddressRequestSchema.parse(req.body);
      const created = await addressService.createAddress(req.auth.userId, input);
      res.status(HTTP_STATUS.CREATED).json(created);
    },
  };
}
