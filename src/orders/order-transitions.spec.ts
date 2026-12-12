import { BadRequestException } from '@nestjs/common';
import { OrderStatus } from '@prisma/client';
import {
  assertValidOrderTransition,
  canTransitionOrderStatus,
} from './order-transitions';

describe('order-transitions', () => {
  it('permits valid lifecycle transitions', () => {
    expect(canTransitionOrderStatus(OrderStatus.placed, OrderStatus.accepted)).toBe(true);
    expect(canTransitionOrderStatus(OrderStatus.placed, OrderStatus.rejected)).toBe(true);
    expect(canTransitionOrderStatus(OrderStatus.placed, OrderStatus.cancelled)).toBe(true);
    expect(canTransitionOrderStatus(OrderStatus.accepted, OrderStatus.preparing)).toBe(true);
    expect(canTransitionOrderStatus(OrderStatus.accepted, OrderStatus.cancelled)).toBe(true);
    expect(canTransitionOrderStatus(OrderStatus.preparing, OrderStatus.served)).toBe(true);
    expect(canTransitionOrderStatus(OrderStatus.preparing, OrderStatus.cancelled)).toBe(true);
  });

  it('rejects skipping steps or transitioning out of terminal states', () => {
    expect(() =>
      assertValidOrderTransition(OrderStatus.placed, OrderStatus.served),
    ).toThrow(BadRequestException);
    expect(() =>
      assertValidOrderTransition(OrderStatus.served, OrderStatus.cancelled),
    ).toThrow(BadRequestException);
    expect(() =>
      assertValidOrderTransition(OrderStatus.rejected, OrderStatus.accepted),
    ).toThrow(BadRequestException);
    expect(() =>
      assertValidOrderTransition(OrderStatus.cancelled, OrderStatus.preparing),
    ).toThrow(BadRequestException);
  });
});
