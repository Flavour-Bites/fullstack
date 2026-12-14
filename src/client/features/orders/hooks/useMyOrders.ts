import { useQuery, useQueryClient } from '@tanstack/react-query';
import { http } from '@client/lib/http';
import { fetchAllOrders } from '@client/features/orders/api/orders.api';
import { queryKeys } from '@client/lib/queryKeys';
import { useOptionalToast } from '@client/components/Toast';
import type { ApiResponse } from '@/shared/api';
import type { CustomCakeRequest } from '@shared/types';

export function useMyOrders() {
  const queryClient = useQueryClient();
  const toast = useOptionalToast();

  const query = useQuery<CustomCakeRequest[]>({
    queryKey: queryKeys.orders.all,
    queryFn: () => fetchAllOrders<CustomCakeRequest>(),
    staleTime: 30_000,
  });

  const cancelRequest = async (id: string) => {
    try {
      const { data } = await http.delete<ApiResponse>(`/api/requests/${id}`);
      if (data.success) {
        toast?.showToast('Request Cancelled', 'Your cake request has been cancelled.', 'info');
        await queryClient.invalidateQueries({ queryKey: queryKeys.orders.all });
        return true;
      }
      throw new Error(data.error || 'Failed to cancel request');
    } catch (err: any) {
      const msg = err?.response?.data?.error || err.message || 'Unable to cancel request.';
      toast?.showToast('Cancellation Failed', msg, 'error');
      return false;
    }
  };

  const acceptPrice = async (id: string) => {
    try {
      const { data } = await http.post<ApiResponse<{ request: CustomCakeRequest }>>(`/api/requests/${id}/accept-price`, {});
      if (data.success) {
        toast?.showToast('Price Accepted', 'Your order is confirmed. Yodit will begin crafting your cake.', 'success');
        await queryClient.invalidateQueries({ queryKey: queryKeys.orders.all });
        return true;
      }
      throw new Error(data.error || 'Failed to accept price');
    } catch (err: any) {
      const msg = err?.response?.data?.error || err.message || 'Unable to accept price.';
      toast?.showToast('Action Failed', msg, 'error');
      return false;
    }
  };

  const submitDepositProof = async (
    id: string,
    payload: { paymentMethod: 'telebirr' | 'cbe'; reference: string },
  ) => {
    try {
      const { data } = await http.post<ApiResponse<{ request: CustomCakeRequest }>>(
        `/api/requests/${id}/deposit-proof`,
        payload,
      );
      if (data.success) {
        toast?.showToast(
          'Payment Reference Submitted',
          'Yodit has been notified to verify your 40% deposit.',
          'success',
        );
        await queryClient.invalidateQueries({ queryKey: queryKeys.orders.all });
        return true;
      }
      throw new Error(data.error || 'Failed to submit payment reference');
    } catch (err: any) {
      const msg = err?.response?.data?.error || err.message || 'Unable to submit payment reference.';
      toast?.showToast('Submission Failed', msg, 'error');
      return false;
    }
  };

  return {
    requests: query.data ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
    cancelRequest,
    acceptPrice,
    submitDepositProof,
  };
}
