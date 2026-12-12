import { BadRequestException } from '@nestjs/common';
import { OrderStatus } from '@prisma/client';

const ALLOWED_ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  [OrderStatus.placed]: [
    OrderStatus.accepted,
    OrderStatus.rejected,
    OrderStatus.cancelled,
  ],
  [OrderStatus.accepted]: [OrderStatus.preparing, OrderStatus.cancelled],
  [OrderStatus.preparing]: [OrderStatus.served, OrderStatus.cancelled],
  [OrderStatus.served]: [],
  [OrderStatus.rejected]: [],
  [OrderStatus.cancelled]: [],
};

export function canTransitionOrderStatus(
  from: OrderStatus,
  to: OrderStatus,
): boolean {
  return ALLOWED_ORDER_TRANSITIONS[from].includes(to);
}

export function assertValidOrderTransition(
  from: OrderStatus,
  to: OrderStatus,
): void {
  if (!canTransitionOrderStatus(from, to)) {
    throw new BadRequestException(
      `Invalid order status transition from '${from}' to '${to}'`,
    );
  }
}
