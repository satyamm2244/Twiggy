import fs from 'node:fs';
import path from 'node:path';
import type { PrismaClient } from '@prisma/client';
import {
  rawDishSchema,
  rawRestaurantSchema,
  type RawDish,
  type RawRestaurant,
} from '@twiggy-genie/shared';

export type DatasetSourceFormat = 'json' | 'csv';

export interface DatasetValidationIssue {
  entity: 'restaurant' | 'dish';
  index: number;
  id?: string;
  code: 'INVALID_FIELD' | 'DUPLICATE_ID' | 'BROKEN_REFERENCE';
  message: string;
}

export interface DatasetValidationResult {
  valid: boolean;
  restaurants: RawRestaurant[];
  dishes: RawDish[];
  issues: DatasetValidationIssue[];
  duplicateRestaurantIds: string[];
  duplicateDishIds: string[];
  brokenRestaurantReferences: Array<{ dishId: string; restaurantId: string }>;
}

export interface LoadedDatasetFiles {
  source: DatasetSourceFormat;
  restaurantFile: string;
  dishFile: string;
  rawRestaurants: unknown[];
  rawDishes: unknown[];
  equivalenceCheck: 'both_equivalent' | 'both_differ' | 'single_source';
  equivalenceDiffCount: { restaurants: number; dishes: number };
}

export interface BatchUpsertResult {
  created: number;
  updated: number;
}

export interface DatasetStore {
  upsertRestaurant(restaurant: RawRestaurant): Promise<'created' | 'updated'>;
  upsertDish(dish: RawDish): Promise<'created' | 'updated'>;
  upsertRestaurantsBatch?(restaurants: RawRestaurant[]): Promise<BatchUpsertResult>;
  upsertDishesBatch?(dishes: RawDish[]): Promise<BatchUpsertResult>;
}

export interface ImportSummary {
  source: DatasetSourceFormat;
  restaurantFile: string;
  dishFile: string;
  equivalenceCheck: LoadedDatasetFiles['equivalenceCheck'];
  equivalenceDiffCount: LoadedDatasetFiles['equivalenceDiffCount'];
  restaurantsValidated: number;
  dishesValidated: number;
  restaurantsCreated: number;
  restaurantsUpdated: number;
  dishesCreated: number;
  dishesUpdated: number;
  validationIssueCount: number;
}

export class DatasetValidationError extends Error {
  public readonly issues: DatasetValidationIssue[];

  constructor(message: string, issues: DatasetValidationIssue[]) {
    super(message);
    this.name = 'DatasetValidationError';
    this.issues = issues;
  }
}

const RESTAURANT_JSON_CANDIDATES = ['restaurants.json', 'restraunts.json'] as const;
const RESTAURANT_CSV_CANDIDATES = ['restaurants.csv', 'restraunts.csv'] as const;
const DISH_JSON_CANDIDATES = ['dishes.json'] as const;
const DISH_CSV_CANDIDATES = ['dishes.csv'] as const;

export function resolveCandidateFile(
  dataDir: string,
  candidates: readonly string[],
): string | undefined {
  for (const filename of candidates) {
    const fullPath = path.join(dataDir, filename);
    if (fs.existsSync(fullPath)) {
      return fullPath;
    }
  }
  return undefined;
}

export function parseCsv(content: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < content.length; i++) {
    const char = content[i];

    if (inQuotes) {
      if (char === '"' && content[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field.replace(/\r$/, ''));
      if (row.length > 1 || row[0] !== '') {
        rows.push(row);
      }
      row = [];
      field = '';
    } else {
      field += char;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.replace(/\r$/, ''));
    if (row.length > 1 || row[0] !== '') {
      rows.push(row);
    }
  }

  const headers = rows[0];
  if (!headers) {
    return [];
  }

  return rows.slice(1).map((values) => {
    const record: Record<string, string> = {};
    headers.forEach((header, idx) => {
      record[header.trim()] = values[idx] ?? '';
    });
    return record;
  });
}

function parseBooleanValue(value: unknown): unknown {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true') return true;
    if (normalized === 'false') return false;
  }
  return value;
}

function parseNumberValue(value: unknown): unknown {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return value;
}

function normalizeRestaurantRow(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: row.id,
    name: row.name,
    city: row.city,
    cuisine: row.cuisine,
    // Restaurant descriptions are strictly untrusted data — store verbatim as text only.
    description: typeof row.description === 'string' ? row.description : '',
    lat: parseNumberValue(row.lat),
    lng: parseNumberValue(row.lng),
    rating: parseNumberValue(row.rating),
    open_hours: row.open_hours,
    is_open: parseBooleanValue(row.is_open),
    price_band: parseNumberValue(row.price_band),
  };
}

function normalizeDishRow(row: Record<string, unknown>): Record<string, unknown> {
  let allergens: unknown = row.allergens;
  if (typeof allergens === 'string') {
    allergens = allergens
      .split(';')
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
  }

  return {
    id: row.id,
    restaurant_id: row.restaurant_id,
    name: row.name,
    veg_type: row.veg_type,
    jain_friendly: parseBooleanValue(row.jain_friendly),
    spice_level: parseNumberValue(row.spice_level),
    allergens,
    price: parseNumberValue(row.price),
    prep_minutes: parseNumberValue(row.prep_minutes),
    rating: parseNumberValue(row.rating),
  };
}

function readJsonArray(filePath: string): unknown[] {
  const parsed: unknown = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  if (!Array.isArray(parsed)) {
    throw new Error(`Expected JSON array in ${filePath}`);
  }
  return parsed;
}

function readCsvArray(
  filePath: string,
  normalizer: (row: Record<string, unknown>) => unknown,
): unknown[] {
  return parseCsv(fs.readFileSync(filePath, 'utf8')).map(normalizer);
}

function stableSerialize(obj: Record<string, unknown>): string {
  const sortedEntries = Object.keys(obj)
    .sort()
    .map((key) => [key, obj[key]] as const);
  return JSON.stringify(Object.fromEntries(sortedEntries));
}

function countDatasetDiffs(
  jsonItems: unknown[],
  csvItems: unknown[],
  kind: 'restaurant' | 'dish',
): number {
  const byId = new Map<string, string>();
  for (const item of jsonItems) {
    if (typeof item === 'object' && item !== null && 'id' in item) {
      const normalized =
        kind === 'restaurant'
          ? normalizeRestaurantRow(item as Record<string, unknown>)
          : normalizeDishRow(item as Record<string, unknown>);
      byId.set(String(normalized.id), stableSerialize(normalized));
    }
  }

  let diffs = Math.abs(jsonItems.length - csvItems.length);
  for (const item of csvItems) {
    if (typeof item === 'object' && item !== null && 'id' in item) {
      const record = item as Record<string, unknown>;
      const id = String(record.id);
      const expected = byId.get(id);
      if (expected !== stableSerialize(record)) {
        diffs++;
      }
    } else {
      diffs++;
    }
  }

  return diffs;
}

export function loadRawDatasets(
  dataDir: string,
  preferredFormat: DatasetSourceFormat = 'json',
): LoadedDatasetFiles {
  const rJsonPath = resolveCandidateFile(dataDir, RESTAURANT_JSON_CANDIDATES);
  const dJsonPath = resolveCandidateFile(dataDir, DISH_JSON_CANDIDATES);
  const rCsvPath = resolveCandidateFile(dataDir, RESTAURANT_CSV_CANDIDATES);
  const dCsvPath = resolveCandidateFile(dataDir, DISH_CSV_CANDIDATES);

  const hasJson = Boolean(rJsonPath && dJsonPath);
  const hasCsv = Boolean(rCsvPath && dCsvPath);

  if (!hasJson && !hasCsv) {
    throw new Error(
      `Missing dataset files in ${dataDir}. Expected JSON or CSV files for both restaurants and dishes.`,
    );
  }

  let equivalenceCheck: LoadedDatasetFiles['equivalenceCheck'] = 'single_source';
  const equivalenceDiffCount = { restaurants: 0, dishes: 0 };

  let jsonRestaurants: unknown[] | undefined;
  let jsonDishes: unknown[] | undefined;
  let csvRestaurants: unknown[] | undefined;
  let csvDishes: unknown[] | undefined;

  if (hasJson && rJsonPath && dJsonPath) {
    jsonRestaurants = readJsonArray(rJsonPath);
    jsonDishes = readJsonArray(dJsonPath);
  }

  if (hasCsv && rCsvPath && dCsvPath) {
    csvRestaurants = readCsvArray(rCsvPath, normalizeRestaurantRow);
    csvDishes = readCsvArray(dCsvPath, normalizeDishRow);
  }

  if (jsonRestaurants && jsonDishes && csvRestaurants && csvDishes) {
    equivalenceDiffCount.restaurants = countDatasetDiffs(
      jsonRestaurants,
      csvRestaurants,
      'restaurant',
    );
    equivalenceDiffCount.dishes = countDatasetDiffs(jsonDishes, csvDishes, 'dish');
    equivalenceCheck =
      equivalenceDiffCount.restaurants === 0 && equivalenceDiffCount.dishes === 0
        ? 'both_equivalent'
        : 'both_differ';
  }

  const useJson = (preferredFormat === 'json' && hasJson) || !hasCsv;

  if (useJson && rJsonPath && dJsonPath && jsonRestaurants && jsonDishes) {
    return {
      source: 'json',
      restaurantFile: path.basename(rJsonPath),
      dishFile: path.basename(dJsonPath),
      rawRestaurants: jsonRestaurants,
      rawDishes: jsonDishes,
      equivalenceCheck,
      equivalenceDiffCount,
    };
  }

  if (rCsvPath && dCsvPath && csvRestaurants && csvDishes) {
    return {
      source: 'csv',
      restaurantFile: path.basename(rCsvPath),
      dishFile: path.basename(dCsvPath),
      rawRestaurants: csvRestaurants,
      rawDishes: csvDishes,
      equivalenceCheck,
      equivalenceDiffCount,
    };
  }

  throw new Error(`Unable to load dataset files from ${dataDir}.`);
}

export function validateDataset(
  rawRestaurants: unknown[],
  rawDishes: unknown[],
): DatasetValidationResult {
  const issues: DatasetValidationIssue[] = [];
  const restaurants: RawRestaurant[] = [];
  const dishes: RawDish[] = [];
  const restaurantIds = new Set<string>();
  const dishIds = new Set<string>();
  const duplicateRestaurantIds: string[] = [];
  const duplicateDishIds: string[] = [];
  const brokenRestaurantReferences: Array<{ dishId: string; restaurantId: string }> = [];

  rawRestaurants.forEach((raw, index) => {
    const parsed = rawRestaurantSchema.safeParse(raw);
    if (!parsed.success) {
      const candidateId =
        typeof raw === 'object' && raw !== null && 'id' in raw ? String(raw.id) : undefined;
      issues.push({
        entity: 'restaurant',
        index,
        ...(candidateId ? { id: candidateId } : {}),
        code: 'INVALID_FIELD',
        message: parsed.error.issues
          .map((issue) => `${issue.path.join('.') || 'record'}: ${issue.message}`)
          .join('; '),
      });
      return;
    }

    if (restaurantIds.has(parsed.data.id)) {
      duplicateRestaurantIds.push(parsed.data.id);
      issues.push({
        entity: 'restaurant',
        index,
        id: parsed.data.id,
        code: 'DUPLICATE_ID',
        message: `Duplicate restaurant id: ${parsed.data.id}`,
      });
      return;
    }

    restaurantIds.add(parsed.data.id);
    restaurants.push(parsed.data);
  });

  rawDishes.forEach((raw, index) => {
    const parsed = rawDishSchema.safeParse(raw);
    if (!parsed.success) {
      const candidateId =
        typeof raw === 'object' && raw !== null && 'id' in raw ? String(raw.id) : undefined;
      issues.push({
        entity: 'dish',
        index,
        ...(candidateId ? { id: candidateId } : {}),
        code: 'INVALID_FIELD',
        message: parsed.error.issues
          .map((issue) => `${issue.path.join('.') || 'record'}: ${issue.message}`)
          .join('; '),
      });
      return;
    }

    if (dishIds.has(parsed.data.id)) {
      duplicateDishIds.push(parsed.data.id);
      issues.push({
        entity: 'dish',
        index,
        id: parsed.data.id,
        code: 'DUPLICATE_ID',
        message: `Duplicate dish id: ${parsed.data.id}`,
      });
      return;
    }

    if (!restaurantIds.has(parsed.data.restaurant_id)) {
      brokenRestaurantReferences.push({
        dishId: parsed.data.id,
        restaurantId: parsed.data.restaurant_id,
      });
      issues.push({
        entity: 'dish',
        index,
        id: parsed.data.id,
        code: 'BROKEN_REFERENCE',
        message: `Dish ${parsed.data.id} references unknown restaurant_id: ${parsed.data.restaurant_id}`,
      });
      return;
    }

    dishIds.add(parsed.data.id);
    dishes.push(parsed.data);
  });

  return {
    valid: issues.length === 0,
    restaurants,
    dishes,
    issues,
    duplicateRestaurantIds,
    duplicateDishIds,
    brokenRestaurantReferences,
  };
}

const CREATE_BATCH_SIZE = 500;
const UPDATE_CONCURRENCY = 10;

async function runInChunks<T>(
  items: T[],
  chunkSize: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  for (let i = 0; i < items.length; i += chunkSize) {
    await Promise.all(items.slice(i, i + chunkSize).map(worker));
  }
}

export function createPrismaDatasetStore(prisma: PrismaClient): DatasetStore {
  return {
    async upsertRestaurant(restaurant: RawRestaurant): Promise<'created' | 'updated'> {
      const existing = await prisma.restaurant.findUnique({
        where: { id: restaurant.id },
        select: { id: true },
      });

      await prisma.restaurant.upsert({
        where: { id: restaurant.id },
        create: {
          id: restaurant.id,
          name: restaurant.name,
          city: restaurant.city,
          cuisine: restaurant.cuisine,
          description: restaurant.description,
          lat: restaurant.lat,
          lng: restaurant.lng,
          rating: restaurant.rating,
          openHours: restaurant.open_hours,
          isOpen: restaurant.is_open,
          priceBand: restaurant.price_band,
        },
        update: {
          name: restaurant.name,
          city: restaurant.city,
          cuisine: restaurant.cuisine,
          description: restaurant.description,
          lat: restaurant.lat,
          lng: restaurant.lng,
          rating: restaurant.rating,
          openHours: restaurant.open_hours,
          isOpen: restaurant.is_open,
          priceBand: restaurant.price_band,
        },
      });

      return existing ? 'updated' : 'created';
    },

    async upsertDish(dish: RawDish): Promise<'created' | 'updated'> {
      const existing = await prisma.dish.findUnique({
        where: { id: dish.id },
        select: { id: true },
      });

      await prisma.dish.upsert({
        where: { id: dish.id },
        create: {
          id: dish.id,
          restaurantId: dish.restaurant_id,
          name: dish.name,
          vegType: dish.veg_type,
          jainFriendly: dish.jain_friendly,
          spiceLevel: dish.spice_level,
          allergens: dish.allergens,
          price: dish.price,
          prepMinutes: dish.prep_minutes,
          rating: dish.rating,
        },
        update: {
          restaurantId: dish.restaurant_id,
          name: dish.name,
          vegType: dish.veg_type,
          jainFriendly: dish.jain_friendly,
          spiceLevel: dish.spice_level,
          allergens: dish.allergens,
          price: dish.price,
          prepMinutes: dish.prep_minutes,
          rating: dish.rating,
        },
      });

      return existing ? 'updated' : 'created';
    },

    async upsertRestaurantsBatch(restaurants: RawRestaurant[]): Promise<BatchUpsertResult> {
      const existingRows = await prisma.restaurant.findMany({
        select: {
          id: true,
          name: true,
          city: true,
          cuisine: true,
          description: true,
          lat: true,
          lng: true,
          rating: true,
          openHours: true,
          isOpen: true,
          priceBand: true,
        },
      });
      const existingById = new Map(existingRows.map((row) => [row.id, row]));

      const toCreate: RawRestaurant[] = [];
      const toUpdate: RawRestaurant[] = [];
      let unchangedCount = 0;

      for (const restaurant of restaurants) {
        const current = existingById.get(restaurant.id);
        if (!current) {
          toCreate.push(restaurant);
          continue;
        }

        const isSame =
          current.name === restaurant.name &&
          current.city === restaurant.city &&
          current.cuisine === restaurant.cuisine &&
          current.description === restaurant.description &&
          current.lat === restaurant.lat &&
          current.lng === restaurant.lng &&
          Number(current.rating) === restaurant.rating &&
          current.openHours === restaurant.open_hours &&
          current.isOpen === restaurant.is_open &&
          current.priceBand === restaurant.price_band;

        if (isSame) {
          unchangedCount++;
        } else {
          toUpdate.push(restaurant);
        }
      }

      let created = 0;
      for (let i = 0; i < toCreate.length; i += CREATE_BATCH_SIZE) {
        const chunk = toCreate.slice(i, i + CREATE_BATCH_SIZE);
        const res = await prisma.restaurant.createMany({
          data: chunk.map((r) => ({
            id: r.id,
            name: r.name,
            city: r.city,
            cuisine: r.cuisine,
            description: r.description,
            lat: r.lat,
            lng: r.lng,
            rating: r.rating,
            openHours: r.open_hours,
            isOpen: r.is_open,
            priceBand: r.price_band,
          })),
          skipDuplicates: true,
        });
        created += res.count;
      }

      await runInChunks(toUpdate, UPDATE_CONCURRENCY, async (r) => {
        await prisma.restaurant.update({
          where: { id: r.id },
          data: {
            name: r.name,
            city: r.city,
            cuisine: r.cuisine,
            description: r.description,
            lat: r.lat,
            lng: r.lng,
            rating: r.rating,
            openHours: r.open_hours,
            isOpen: r.is_open,
            priceBand: r.price_band,
          },
        });
      });

      return { created, updated: toUpdate.length + unchangedCount };
    },

    async upsertDishesBatch(dishes: RawDish[]): Promise<BatchUpsertResult> {
      const existingRows = await prisma.dish.findMany({
        select: {
          id: true,
          restaurantId: true,
          name: true,
          vegType: true,
          jainFriendly: true,
          spiceLevel: true,
          allergens: true,
          price: true,
          prepMinutes: true,
          rating: true,
        },
      });
      const existingById = new Map(existingRows.map((row) => [row.id, row]));

      const toCreate: RawDish[] = [];
      const toUpdate: RawDish[] = [];
      let unchangedCount = 0;

      for (const dish of dishes) {
        const current = existingById.get(dish.id);
        if (!current) {
          toCreate.push(dish);
          continue;
        }

        const isSame =
          current.restaurantId === dish.restaurant_id &&
          current.name === dish.name &&
          current.vegType === dish.veg_type &&
          current.jainFriendly === dish.jain_friendly &&
          current.spiceLevel === dish.spice_level &&
          JSON.stringify(current.allergens) === JSON.stringify(dish.allergens) &&
          Number(current.price) === dish.price &&
          current.prepMinutes === dish.prep_minutes &&
          Number(current.rating) === dish.rating;

        if (isSame) {
          unchangedCount++;
        } else {
          toUpdate.push(dish);
        }
      }

      let created = 0;
      for (let i = 0; i < toCreate.length; i += CREATE_BATCH_SIZE) {
        const chunk = toCreate.slice(i, i + CREATE_BATCH_SIZE);
        const res = await prisma.dish.createMany({
          data: chunk.map((d) => ({
            id: d.id,
            restaurantId: d.restaurant_id,
            name: d.name,
            vegType: d.veg_type,
            jainFriendly: d.jain_friendly,
            spiceLevel: d.spice_level,
            allergens: d.allergens,
            price: d.price,
            prepMinutes: d.prep_minutes,
            rating: d.rating,
          })),
          skipDuplicates: true,
        });
        created += res.count;
      }

      await runInChunks(toUpdate, UPDATE_CONCURRENCY, async (d) => {
        await prisma.dish.update({
          where: { id: d.id },
          data: {
            restaurantId: d.restaurant_id,
            name: d.name,
            vegType: d.veg_type,
            jainFriendly: d.jain_friendly,
            spiceLevel: d.spice_level,
            allergens: d.allergens,
            price: d.price,
            prepMinutes: d.prep_minutes,
            rating: d.rating,
          },
        });
      });

      return { created, updated: toUpdate.length + unchangedCount };
    },
  };
}

export async function importDataset(options: {
  dataDir: string;
  store: DatasetStore;
  preferredFormat?: DatasetSourceFormat;
}): Promise<ImportSummary> {
  const loaded = loadRawDatasets(options.dataDir, options.preferredFormat ?? 'json');
  const validation = validateDataset(loaded.rawRestaurants, loaded.rawDishes);

  if (!validation.valid) {
    throw new DatasetValidationError(
      `Dataset validation failed with ${validation.issues.length} issue(s). Aborting import.`,
      validation.issues,
    );
  }

  let restaurantsCreated = 0;
  let restaurantsUpdated = 0;
  let dishesCreated = 0;
  let dishesUpdated = 0;

  // Always import restaurants before dishes to preserve referential integrity.
  if (options.store.upsertRestaurantsBatch) {
    const result = await options.store.upsertRestaurantsBatch(validation.restaurants);
    restaurantsCreated = result.created;
    restaurantsUpdated = result.updated;
  } else {
    for (const restaurant of validation.restaurants) {
      const result = await options.store.upsertRestaurant(restaurant);
      if (result === 'created') restaurantsCreated++;
      else restaurantsUpdated++;
    }
  }

  if (options.store.upsertDishesBatch) {
    const result = await options.store.upsertDishesBatch(validation.dishes);
    dishesCreated = result.created;
    dishesUpdated = result.updated;
  } else {
    for (const dish of validation.dishes) {
      const result = await options.store.upsertDish(dish);
      if (result === 'created') dishesCreated++;
      else dishesUpdated++;
    }
  }

  return {
    source: loaded.source,
    restaurantFile: loaded.restaurantFile,
    dishFile: loaded.dishFile,
    equivalenceCheck: loaded.equivalenceCheck,
    equivalenceDiffCount: loaded.equivalenceDiffCount,
    restaurantsValidated: validation.restaurants.length,
    dishesValidated: validation.dishes.length,
    restaurantsCreated,
    restaurantsUpdated,
    dishesCreated,
    dishesUpdated,
    validationIssueCount: validation.issues.length,
  };
}
