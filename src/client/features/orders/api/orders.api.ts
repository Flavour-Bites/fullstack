import { apiGet } from '@client/lib/http';

export const ORDERS_PAGE_SIZE = 200;

export async function fetchAllOrders<T>(options: { includeDeleted?: boolean } = {}): Promise<T[]> {
  const orders: T[] = [];
  let offset = 0;

  while (true) {
    const { requests } = await apiGet<{ requests?: T[] }>('/api/requests', {
      params: {
        limit: ORDERS_PAGE_SIZE,
        offset,
        ...(options.includeDeleted ? { includeDeleted: 'true' } : {}),
      },
    });
    const page = requests ?? [];
    orders.push(...page);

    if (page.length < ORDERS_PAGE_SIZE) {
      return orders;
    }

    offset += ORDERS_PAGE_SIZE;
  }
}
