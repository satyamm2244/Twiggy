import type { PrismaClient } from '@prisma/client';
import type { Address, CreateAddressRequest } from '@twiggy-genie/shared';

export interface AddressRepository {
  listByUserId(userId: string): Promise<Address[]>;
  createForUser(userId: string, input: CreateAddressRequest): Promise<Address>;
}

function mapAddress(row: {
  id: string;
  label: string;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  postalCode: string;
  lat: number | null;
  lng: number | null;
  isDefault: boolean;
}): Address {
  return {
    id: row.id,
    label: row.label,
    line1: row.line1,
    ...(row.line2 ? { line2: row.line2 } : {}),
    city: row.city,
    state: row.state,
    postalCode: row.postalCode,
    lat: row.lat,
    lng: row.lng,
    isDefault: row.isDefault,
  };
}

export function createPrismaAddressRepository(prisma: PrismaClient): AddressRepository {
  return {
    async listByUserId(userId: string): Promise<Address[]> {
      const rows = await prisma.address.findMany({
        where: { userId },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      });
      return rows.map(mapAddress);
    },

    async createForUser(userId: string, input: CreateAddressRequest): Promise<Address> {
      const created = await prisma.$transaction(async (tx) => {
        if (input.isDefault) {
          await tx.address.updateMany({
            where: { userId, isDefault: true },
            data: { isDefault: false },
          });
        }

        // Never fabricate coordinates: persist null when caller omits lat/lng.
        return tx.address.create({
          data: {
            userId,
            label: input.label,
            line1: input.line1,
            line2: input.line2 ?? null,
            city: input.city,
            state: input.state,
            postalCode: input.postalCode,
            lat: input.lat ?? null,
            lng: input.lng ?? null,
            isDefault: input.isDefault,
          },
        });
      });

      return mapAddress(created);
    },
  };
}
