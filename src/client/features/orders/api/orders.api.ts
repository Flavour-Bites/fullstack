import { http } from '@client/lib/http';
import type { ApiResponse } from '@/shared/api';

export const ORDERS_PAGE_SIZE = 200;

export async function fetchAllOrders<T>(options: { includeDeleted?: boolean } = {}): Promise<T[]> {
  const orders: T[] = [];
  let offset = 0;

  while (true) {
    const { data } = await http.get<ApiResponse<{ requests?: T[] }>>('/api/requests', {
      params: {
        limit: ORDERS_PAGE_SIZE,
        offset,
        ...(options.includeDeleted ? { includeDeleted: 'true' } : {}),
      },
    });

    if (!data.success) {
      throw new Error(data.error || 'Failed to fetch orders');
    }

    const page = data.requests ?? [];
    orders.push(...page);

    if (page.length < ORDERS_PAGE_SIZE) {
      return orders;
    }

    offset += ORDERS_PAGE_SIZE;
  }
}
