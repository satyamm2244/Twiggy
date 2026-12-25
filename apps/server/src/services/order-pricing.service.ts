import { HIGH_VALUE_ORDER_THRESHOLD_INR, type PriceBreakdown } from '@twiggy-genie/shared';
import { env } from '../config/env.js';

export interface OrderPricingConfig {
  taxRate: number;
  deliveryFeeInr: number;
  highValueThresholdInr: number;
}

export function roundToPaise(amount: number): number {
  return Math.round(amount * 100) / 100;
}

export function getDefaultOrderPricingConfig(): OrderPricingConfig {
  return {
    taxRate: env.ORDER_TAX_RATE,
    deliveryFeeInr: env.ORDER_DELIVERY_FEE_INR,
    highValueThresholdInr: HIGH_VALUE_ORDER_THRESHOLD_INR,
  };
}

export function calculateOrderPricing(
  items: Array<{ unitPriceInr: number; quantity: number }>,
  config: OrderPricingConfig = getDefaultOrderPricingConfig(),
): PriceBreakdown {
  let subtotalInr = 0;
  for (const item of items) {
    const lineTotal = roundToPaise(roundToPaise(item.unitPriceInr) * item.quantity);
    subtotalInr = roundToPaise(subtotalInr + lineTotal);
  }

  const taxesInr = roundToPaise(subtotalInr * config.taxRate);
  const deliveryFeeInr = subtotalInr > 0 ? roundToPaise(config.deliveryFeeInr) : 0;
  const discountInr = 0;
  const totalInr = roundToPaise(subtotalInr + taxesInr + deliveryFeeInr - discountInr);

  return {
    subtotalInr,
    deliveryFeeInr,
    taxesInr,
    discountInr,
    totalInr,
    currency: 'INR',
  };
}

export function isHighValueOrder(
  totalInr: number,
  thresholdInr: number = HIGH_VALUE_ORDER_THRESHOLD_INR,
): boolean {
  return roundToPaise(totalInr) > roundToPaise(thresholdInr);
}
