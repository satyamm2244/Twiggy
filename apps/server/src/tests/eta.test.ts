import { describe, expect, it } from 'vitest';
import {
  calculateDeliveryEta,
  calculateHaversineDistanceKm,
  isValidCoordinates,
} from '../services/eta.service.js';

describe('delivery ETA service', () => {
  const bengaluruCenter = { lat: 12.9716, lng: 77.5946 };
  const indiranagar = { lat: 12.9784, lng: 77.6408 };

  it('calculates accurate Haversine distance between two coordinates', () => {
    const distance = calculateHaversineDistanceKm(bengaluruCenter, indiranagar);
    expect(distance).toBeGreaterThan(4.5);
    expect(distance).toBeLessThan(5.6);
  });

  it('returns estimated ETA with configurable speed and road factor', () => {
    const eta = calculateDeliveryEta({
      restaurantCoords: bengaluruCenter,
      customerCoords: indiranagar,
      prepMinutes: 15,
      config: {
        avgSpeedKmh: 20,
        roadFactor: 1.3,
        handoffBufferMinutes: 5,
        minTravelMinutes: 5,
      },
    });

    expect(eta.status).toBe('estimated');
    if (eta.status === 'estimated') {
      expect(eta.prepMinutes).toBe(15);
      expect(eta.distanceKm).toBeGreaterThan(5.5);
      expect(eta.travelMinutes).toBeGreaterThanOrEqual(5);
      expect(eta.totalMinutes).toBe(eta.prepMinutes + eta.travelMinutes);
      expect(eta.speedKmh).toBe(20);
      expect(eta.roadFactor).toBe(1.3);
    }
  });

  it('returns unavailable ETA when customer coordinates are missing', () => {
    const eta = calculateDeliveryEta({
      restaurantCoords: bengaluruCenter,
      customerCoords: null,
      prepMinutes: 12,
    });

    expect(eta).toEqual({
      status: 'unavailable',
      reason: 'customer_coordinates_unavailable',
      prepMinutes: 12,
    });
  });

  it('returns unavailable ETA for invalid customer or restaurant coordinates', () => {
    expect(
      calculateDeliveryEta({
        restaurantCoords: bengaluruCenter,
        customerCoords: { lat: 95, lng: 77.5 },
        prepMinutes: 10,
      }),
    ).toEqual({
      status: 'unavailable',
      reason: 'invalid_customer_coordinates',
      prepMinutes: 10,
    });

    expect(
      calculateDeliveryEta({
        restaurantCoords: { lat: Number.NaN, lng: 77.5 },
        customerCoords: indiranagar,
        prepMinutes: 10,
      }),
    ).toEqual({
      status: 'unavailable',
      reason: 'invalid_restaurant_coordinates',
      prepMinutes: 10,
    });

    expect(isValidCoordinates({ lat: 12, lng: 200 })).toBe(false);
    expect(isValidCoordinates({ lat: 12, lng: 77 })).toBe(true);
  });
});
