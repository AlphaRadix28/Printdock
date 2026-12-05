import { Prisma } from '@prisma/client';
import { recordOrderStatusChangeInSummary } from './daily-summary';
import { getIstDateString } from './time';

export type OrderStatus = 'new' | 'accepted' | 'printing' | 'done' | 'rejected' | 'cancelled';

export const ACTIVE_ORDER_STATUSES: OrderStatus[] = ['new', 'accepted', 'printing'];
export const TERMINAL_ORDER_STATUSES = new Set<string>(['done', 'rejected', 'cancelled']);

const PERMITTED_TRANSITIONS: Record<string, Set<string>> = {
  new: new Set(['accepted', 'printing', 'done', 'rejected', 'cancelled']),
  accepted: new Set(['printing', 'done', 'rejected']),
  printing: new Set(['done', 'rejected']),
  done: new Set(),
  rejected: new Set(),
  cancelled: new Set(),
};

export function isOrderTerminal(status: string): boolean {
  return TERMINAL_ORDER_STATUSES.has(status);
}

export function canTransitionOrder(fromStatus: string, toStatus: string): boolean {
  return Boolean(PERMITTED_TRANSITIONS[fromStatus]?.has(toStatus));
}

/**
 * Shared atomic completion path used by both `mark_done` and the final per-file print.
 * Returns whether this call actually performed the transition to `'done'`.
 */
export async function finalizeOrderDoneInTx(
  tx: Prisma.TransactionClient,
  params: {
    orderId: string;
    shopId: number;
    previousStatus: string;
    openedAt: Date | null;
    createdAt: Date;
    now: Date;
  }
): Promise<boolean> {
  if (!canTransitionOrder(params.previousStatus, 'done')) {
    return false;
  }

  const res = await tx.printOrder.updateMany({
    where: {
      id: params.orderId,
      shopId: params.shopId,
      status: params.previousStatus,
    },
    data: {
      status: 'done',
      isRead: true,
      openedAt: params.openedAt ?? params.now,
      filesDeleted: true,
      deleteFilesAt: params.now,
    },
  });

  if (res.count !== 1) {
    return false;
  }

  await recordOrderStatusChangeInSummary(
    {
      shopId: params.shopId,
      dateIst: getIstDateString(params.createdAt),
      previousStatus: params.previousStatus,
      newStatus: 'done',
    },
    tx
  );

  return true;
}
