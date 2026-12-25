import { Router, type RequestHandler, type Router as ExpressRouter } from 'express';
import { createAddressController } from '../controllers/address.controller.js';
import type { AddressService } from '../services/address.service.js';

export function createAddressRouter(
  addressService: AddressService,
  requireAuth: RequestHandler,
): ExpressRouter {
  const router: ExpressRouter = Router();
  const controller = createAddressController(addressService);

  router.use(requireAuth);
  router.get('/', controller.listAddresses);
  router.post('/', controller.createAddress);

  return router;
}
