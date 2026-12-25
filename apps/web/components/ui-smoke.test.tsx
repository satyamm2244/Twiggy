import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { OrderPreviewResponse, OrderResponse, OrderStatus } from '@twiggy-genie/shared';
import { AuthPanel } from './auth/auth-panel';
import { OrderPreviewCard } from './chat/order-preview-card';
import { ToolTraceCard } from './chat/tool-trace-card';
import { AddressesPanel } from './sidebar/addresses-panel';
import { CartPanel } from './sidebar/cart-panel';
import { OrdersPanel } from './sidebar/orders-panel';

function makePreview(overrides: Partial<OrderPreviewResponse> = {}): OrderPreviewResponse {
  return {
    confirmationId: 'conf-token-secret',
    expiresAt: '2026-12-25T12:00:00.000Z',
    cartId: 'cart-1',
    cartVersion: 3,
    restaurant: {
      id: 'R001',
      name: 'Chaat Hub',
      cuisine: 'South Indian',
      city: 'Bengaluru',
      openHours: '09:00-23:00',
      isOpen: true,
    },
    deliveryAddress: null,
    items: [
      {
        dishId: 'D0001',
        dishName: 'Masala Dosa',
        quantity: 2,
        unitPriceInr: 150,
        lineTotalInr: 300,
        vegType: 'veg',
        jainFriendly: false,
        prepMinutes: 15,
      },
    ],
    pricing: {
      subtotalInr: 300,
      taxesInr: 15,
      deliveryFeeInr: 40,
      discountInr: 0,
      totalInr: 355,
      currency: 'INR',
    },
    deliveryEta: {
      status: 'unavailable',
      reason: 'customer_coordinates_unavailable',
      prepMinutes: 15,
    },
    requiresHighValueApproval: false,
    highValueThresholdInr: 2000,
    ...overrides,
  };
}

function makeOrder(status: OrderStatus): OrderResponse {
  return {
    id: 'order-12345678',
    userId: 'user-1',
    status,
    restaurant: {
      id: 'R001',
      name: 'Chaat Hub',
      cuisine: 'South Indian',
      city: 'Bengaluru',
      openHours: '09:00-23:00',
      isOpen: true,
    },
    deliveryAddress: {
      label: 'Home',
      line1: '12 MG Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      postalCode: '560001',
      lat: null,
      lng: null,
    },
    items: [
      {
        id: 'oi-1',
        dishId: 'D0001',
        dishName: 'Masala Dosa',
        quantity: 1,
        unitPriceInr: 150,
        lineTotalInr: 150,
      },
    ],
    pricing: {
      subtotalInr: 150,
      taxesInr: 7.5,
      deliveryFeeInr: 40,
      discountInr: 0,
      totalInr: 197.5,
      currency: 'INR',
    },
    statusHistory: [
      {
        id: 'h-1',
        fromStatus: null,
        toStatus: status,
        actor: 'system',
        createdAt: '2026-12-25T10:00:00.000Z',
      },
    ],
    createdAt: '2026-12-25T10:00:00.000Z',
    updatedAt: '2026-12-25T10:00:00.000Z',
  };
}

describe('ToolTraceCard', () => {
  it('labels MCP calls distinctly from REST Cart actions', () => {
    const mcpHtml = renderToStaticMarkup(
      <ToolTraceCard
        item={{
          status: 'done',
          trace: {
            callId: 'c1',
            toolName: 'search_restaurants',
            source: 'mcp',
            args: { city: 'Bengaluru' },
            ok: true,
            durationMs: 42,
            summary: 'Found 5 restaurant(s).',
          },
        }}
      />,
    );
    const restHtml = renderToStaticMarkup(
      <ToolTraceCard
        item={{
          status: 'done',
          trace: {
            callId: 'c2',
            toolName: 'rest_update_cart_item',
            source: 'rest_cart',
            args: { itemId: 'i1', quantity: 2 },
            ok: true,
            durationMs: 18,
            summary: 'Cart v2 updated.',
          },
        }}
      />,
    );

    expect(mcpHtml).toContain('MCP');
    expect(mcpHtml).not.toContain('REST Cart');
    expect(mcpHtml).toContain('search_restaurants');
    expect(restHtml).toContain('REST Cart');
    expect(restHtml).toContain('rest_update_cart_item');
  });
});

describe('OrderPreviewCard', () => {
  it('shows pricing breakdown and honest ETA unavailable notice', () => {
    const html = renderToStaticMarkup(
      <OrderPreviewCard
        preview={makePreview()}
        warnings={[]}
        onApproveHighValue={vi.fn()}
        onConfirmOrder={vi.fn()}
      />,
    );

    expect(html).toContain('Chaat Hub');
    expect(html).toContain('Subtotal');
    expect(html).toContain('GST / Taxes');
    expect(html).toContain('Delivery fee');
    expect(html).toContain('355');
    expect(html).toContain('Delivery ETA unavailable');
    expect(html).toContain('Confirm &amp; Place Order');
    // Confirmation ID must not leak into rendered HTML text
    expect(html).not.toContain('conf-token-secret');
  });

  it('disables confirmation when explicit budget is exceeded', () => {
    const html = renderToStaticMarkup(
      <OrderPreviewCard
        preview={makePreview()}
        warnings={[
          {
            kind: 'explicit_budget_exceeded',
            budgetInr: 300,
            orderTotalInr: 355,
            message: 'Order total ₹355 exceeds your explicit budget limit of ₹300.',
          },
        ]}
        onApproveHighValue={vi.fn()}
        onConfirmOrder={vi.fn()}
      />,
    );

    expect(html).toContain('exceeds your explicit budget limit');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>.*Confirm &amp; Place Order/);
  });

  it('renders separate two-step high-value approval UI for orders above ₹2,000', () => {
    const html = renderToStaticMarkup(
      <OrderPreviewCard
        preview={makePreview({
          requiresHighValueApproval: true,
          pricing: {
            subtotalInr: 2200,
            taxesInr: 110,
            deliveryFeeInr: 40,
            discountInr: 0,
            totalInr: 2350,
            currency: 'INR',
          },
        })}
        warnings={[]}
        onApproveHighValue={vi.fn()}
        onConfirmOrder={vi.fn()}
      />,
    );

    expect(html).toContain('High-value order protection');
    expect(html).toContain('Step 1: Approve High-Value Order');
    expect(html).toContain('Step 2: Confirm &amp; Place Order');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>.*Step 2: Confirm &amp; Place Order/);
  });
});

describe('OrdersPanel', () => {
  it('shows Cancel Order only for placed and accepted orders', () => {
    const cancellableHtml = renderToStaticMarkup(
      <OrdersPanel
        orders={[makeOrder('placed'), makeOrder('accepted')]}
        loading={false}
        error={null}
        onCancelOrder={vi.fn()}
      />,
    );
    const nonCancellableHtml = renderToStaticMarkup(
      <OrdersPanel
        orders={[
          makeOrder('preparing'),
          makeOrder('out_for_delivery'),
          makeOrder('delivered'),
          makeOrder('cancelled'),
        ]}
        loading={false}
        error={null}
        onCancelOrder={vi.fn()}
      />,
    );

    expect(cancellableHtml.match(/Cancel Order/g)).toHaveLength(2);
    expect(nonCancellableHtml).not.toContain('Cancel Order');
  });
});

describe('AddressesPanel & AuthPanel', () => {
  it('shows honest ETA unavailable note when an address lacks coordinates', () => {
    const html = renderToStaticMarkup(
      <AddressesPanel
        addresses={[
          {
            id: 'a1',
            label: 'Home',
            line1: '12 MG Road',
            city: 'Bengaluru',
            state: 'Karnataka',
            postalCode: '560001',
            isDefault: true,
          },
        ]}
        loading={false}
        onCreateAddress={vi.fn()}
      />,
    );

    expect(html).toContain('No coordinates (ETA unavailable)');
  });

  it('renders Selected badge and Use for delivery selection control in AddressesPanel', () => {
    const html = renderToStaticMarkup(
      <AddressesPanel
        addresses={[
          {
            id: 'a1',
            label: 'Home',
            line1: '12 MG Road',
            city: 'Bengaluru',
            state: 'Karnataka',
            postalCode: '560001',
            isDefault: true,
          },
          {
            id: 'a2',
            label: 'Office',
            line1: '44 Outer Ring Rd',
            city: 'Bengaluru',
            state: 'Karnataka',
            postalCode: '560103',
            lat: 12.9352,
            lng: 77.6245,
            isDefault: false,
          },
        ]}
        loading={false}
        selectedAddressId="a1"
        onSelectAddress={vi.fn()}
        onCreateAddress={vi.fn()}
      />,
    );

    expect(html).toContain('Selected');
    expect(html).toContain('Use for delivery');
  });

  it('renders Demo Profile, Sign In, and Sign Up launcher tabs', () => {
    const html = renderToStaticMarkup(<AuthPanel onAuthenticated={vi.fn()} />);

    expect(html).toContain('Demo Profile');
    expect(html).toContain('Sign In');
    expect(html).toContain('Sign Up');
    expect(html).toContain('Launch Demo Session');
  });

  it('renders the neo-brutalist Your basket panel with address banner, honest ETA pill, and subtotal', () => {
    const html = renderToStaticMarkup(
      <CartPanel
        cart={{
          id: 'c1',
          userId: 'u1',
          version: 2,
          restaurantId: 'R001',
          restaurantName: 'Chaat Hub',
          restaurantIsOpen: true,
          itemCount: 2,
          items: [
            {
              id: 'ci-1',
              restaurantId: 'R001',
              dishId: 'D0001',
              dishName: 'Masala Dosa',
              quantity: 2,
              unitPriceInr: 150,
              lineTotalInr: 300,
              prepMinutes: 15,
              vegType: 'veg',
              jainFriendly: true,
              allergens: ['dairy'],
              allergenInfoStatus: 'provided',
              isAvailable: true,
            },
          ],
          pricing: {
            currency: 'INR',
            subtotalInr: 300,
            taxesInr: 0,
            deliveryFeeInr: 0,
            discountInr: 0,
            totalInr: 300,
          },
          updatedAt: '2026-12-25T10:00:00.000Z',
        }}
        loading={false}
        error={null}
        deliveryAddress={{
          id: 'a1',
          label: 'Home',
          line1: '12 MG Road',
          city: 'Bengaluru',
          state: 'Karnataka',
          postalCode: '560001',
          isDefault: true,
        }}
        onEditAddress={vi.fn()}
        onBrowseMenus={vi.fn()}
        onUpdateQty={vi.fn()}
        onRemoveItem={vi.fn()}
        onClearCart={vi.fn()}
        onPreviewOrder={vi.fn()}
      />,
    );

    expect(html).toContain('Your basket');
    expect(html).toContain('Delivering to');
    expect(html).toContain('12 MG Road');
    expect(html).toContain('ETA unavailable (no GPS)');
    expect(html).toContain('Masala Dosa');
    expect(html).toContain('Preview Order &amp; Checkout');
    expect(html).not.toContain('promo');
  });
});
