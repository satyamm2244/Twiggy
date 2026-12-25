import type { PrismaClient } from '@prisma/client';
import type { Address, Coordinates, UserDiet, UserProfile } from '@twiggy-genie/shared';

export interface CreateUserInput {
  name: string;
  email: string;
  passwordHash: string;
  phone?: string;
  isEvalUser: boolean;
  profile: {
    diet: UserDiet;
    allergens: string[];
    city?: string;
    defaultBudgetInr?: number;
  };
  address?: Omit<Address, 'id'>;
}

export interface UserAuthRecord {
  id: string;
  email: string;
  passwordHash: string;
  user: UserProfile;
}

export interface UserRepository {
  findByEmailForAuth(email: string): Promise<UserAuthRecord | null>;
  findProfileById(userId: string): Promise<UserProfile | null>;
  findDefaultAddressCoords?(userId: string): Promise<Coordinates | null>;
  createUserWithProfile(input: CreateUserInput): Promise<UserProfile>;
}

const publicUserSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  createdAt: true,
  updatedAt: true,
  profile: {
    select: {
      diet: true,
      allergens: true,
      city: true,
      defaultBudgetInr: true,
      spicePreference: true,
    },
  },
  addresses: {
    select: {
      id: true,
      label: true,
      line1: true,
      line2: true,
      city: true,
      state: true,
      postalCode: true,
      isDefault: true,
    },
    orderBy: { createdAt: 'asc' as const },
  },
};

type SelectedUserRow = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  createdAt: Date;
  updatedAt: Date;
  profile: {
    diet: UserDiet;
    allergens: string[];
    city: string | null;
    defaultBudgetInr: { toNumber(): number } | number | null;
    spicePreference: string | null;
  } | null;
  addresses: Array<{
    id: string;
    label: string;
    line1: string;
    line2: string | null;
    city: string;
    state: string;
    postalCode: string;
    isDefault: boolean;
  }>;
};

function toDecimalNumber(value: { toNumber(): number } | number | null): number | undefined {
  if (value === null || value === undefined) return undefined;
  return typeof value === 'number' ? value : value.toNumber();
}

function mapUserToProfile(row: SelectedUserRow): UserProfile {
  const defaultBudgetInr = toDecimalNumber(row.profile?.defaultBudgetInr ?? null);
  const spicePref = row.profile?.spicePreference;

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    ...(row.phone ? { phone: row.phone } : {}),
    profile: {
      diet: row.profile?.diet ?? 'nonveg',
      allergens: row.profile?.allergens ?? [],
      ...(row.profile?.city ? { city: row.profile.city } : {}),
      ...(defaultBudgetInr !== undefined ? { defaultBudgetInr } : {}),
      ...(spicePref === 'mild' || spicePref === 'medium' || spicePref === 'hot'
        ? { spicePreference: spicePref }
        : {}),
    },
    addresses: row.addresses.map((addr) => ({
      id: addr.id,
      label: addr.label,
      line1: addr.line1,
      ...(addr.line2 ? { line2: addr.line2 } : {}),
      city: addr.city,
      state: addr.state,
      postalCode: addr.postalCode,
      isDefault: addr.isDefault,
    })),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function createPrismaUserRepository(prisma: PrismaClient): UserRepository {
  return {
    async findByEmailForAuth(email: string): Promise<UserAuthRecord | null> {
      const row = await prisma.user.findUnique({
        where: { email },
        select: {
          ...publicUserSelect,
          passwordHash: true,
        },
      });

      if (!row) return null;

      return {
        id: row.id,
        email: row.email,
        passwordHash: row.passwordHash,
        user: mapUserToProfile(row),
      };
    },

    async findProfileById(userId: string): Promise<UserProfile | null> {
      const row = await prisma.user.findUnique({
        where: { id: userId },
        select: publicUserSelect,
      });

      return row ? mapUserToProfile(row) : null;
    },

    async findDefaultAddressCoords(userId: string): Promise<Coordinates | null> {
      const address = await prisma.address.findFirst({
        where: {
          userId,
          lat: { not: null },
          lng: { not: null },
        },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
        select: { lat: true, lng: true },
      });

      if (!address || address.lat === null || address.lng === null) {
        return null;
      }

      return { lat: address.lat, lng: address.lng };
    },

    async createUserWithProfile(input: CreateUserInput): Promise<UserProfile> {
      const row = await prisma.user.create({
        data: {
          name: input.name,
          email: input.email,
          passwordHash: input.passwordHash,
          phone: input.phone ?? null,
          isEvalUser: input.isEvalUser,
          profile: {
            create: {
              diet: input.profile.diet,
              allergens: input.profile.allergens,
              city: input.profile.city ?? null,
              defaultBudgetInr: input.profile.defaultBudgetInr ?? null,
            },
          },
          ...(input.address
            ? {
                addresses: {
                  create: {
                    label: input.address.label,
                    line1: input.address.line1,
                    line2: input.address.line2 ?? null,
                    city: input.address.city,
                    state: input.address.state,
                    postalCode: input.address.postalCode,
                    isDefault: input.address.isDefault,
                  },
                },
              }
            : {}),
        },
        select: publicUserSelect,
      });

      return mapUserToProfile(row);
    },
  };
}
