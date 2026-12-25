import type { Coordinates, DeliveryEta } from '@twiggy-genie/shared';
import { env } from '../config/env.js';

export interface DeliveryEtaConfig {
  avgSpeedKmh: number;
  roadFactor: number;
  handoffBufferMinutes: number;
  minTravelMinutes: number;
}

const EARTH_RADIUS_KM = 6371;

function degreesToRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

function roundToTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}

export function getDefaultEtaConfig(): DeliveryEtaConfig {
  return {
    avgSpeedKmh: env.DELIVERY_AVG_SPEED_KMH,
    roadFactor: env.DELIVERY_ROAD_FACTOR,
    handoffBufferMinutes: env.DELIVERY_HANDOFF_BUFFER_MINUTES,
    minTravelMinutes: env.DELIVERY_MIN_TRAVEL_MINUTES,
  };
}

export function isValidCoordinates(
  coords: Partial<Coordinates> | null | undefined,
): coords is Coordinates {
  if (!coords) return false;
  const { lat, lng } = coords;
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Great-circle Haversine distance in kilometers between two geographic coordinates.
 */
export function calculateHaversineDistanceKm(
  origin: Coordinates,
  destination: Coordinates,
): number {
  const latDelta = degreesToRadians(destination.lat - origin.lat);
  const lngDelta = degreesToRadians(destination.lng - origin.lng);
  const originLatRad = degreesToRadians(origin.lat);
  const destLatRad = degreesToRadians(destination.lat);

  const a =
    Math.sin(latDelta / 2) * Math.sin(latDelta / 2) +
    Math.cos(originLatRad) * Math.cos(destLatRad) * Math.sin(lngDelta / 2) * Math.sin(lngDelta / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

export function calculateDeliveryEta(options: {
  restaurantCoords: Partial<Coordinates> | null | undefined;
  customerCoords?: Partial<Coordinates> | null | undefined;
  prepMinutes?: number | null | undefined;
  config?: DeliveryEtaConfig;
}): DeliveryEta {
  const normalizedPrepMinutes =
    typeof options.prepMinutes === 'number' &&
    Number.isFinite(options.prepMinutes) &&
    options.prepMinutes >= 0
      ? Math.round(options.prepMinutes)
      : undefined;

  if (!isValidCoordinates(options.restaurantCoords)) {
    return {
      status: 'unavailable',
      reason: 'invalid_restaurant_coordinates',
      ...(normalizedPrepMinutes !== undefined ? { prepMinutes: normalizedPrepMinutes } : {}),
    };
  }

  if (options.customerCoords === null || options.customerCoords === undefined) {
    return {
      status: 'unavailable',
      reason: 'customer_coordinates_unavailable',
      ...(normalizedPrepMinutes !== undefined ? { prepMinutes: normalizedPrepMinutes } : {}),
    };
  }

  if (!isValidCoordinates(options.customerCoords)) {
    return {
      status: 'unavailable',
      reason: 'invalid_customer_coordinates',
      ...(normalizedPrepMinutes !== undefined ? { prepMinutes: normalizedPrepMinutes } : {}),
    };
  }

  const config = options.config ?? getDefaultEtaConfig();
  const straightLineKm = calculateHaversineDistanceKm(
    options.restaurantCoords,
    options.customerCoords,
  );
  const roadDistanceKm = straightLineKm * config.roadFactor;
  const rawTravelMinutes = (roadDistanceKm / config.avgSpeedKmh) * 60 + config.handoffBufferMinutes;
  const travelMinutes = Math.max(config.minTravelMinutes, Math.ceil(rawTravelMinutes));
  const prepMinutes = normalizedPrepMinutes ?? 0;

  return {
    status: 'estimated',
    distanceKm: roundToTwoDecimals(roadDistanceKm),
    prepMinutes,
    travelMinutes,
    totalMinutes: prepMinutes + travelMinutes,
    speedKmh: config.avgSpeedKmh,
    roadFactor: config.roadFactor,
  };
}
