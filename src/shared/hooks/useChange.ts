import {
  useMutation,
  useQueryClient,
  type QueryKey,
  type UseMutationOptions,
} from "@tanstack/react-query";

/**
 * A mutation after which the queries under `refetch` are read again, whether
 * it worked or not (a failed change may still have changed something).
 */
export function useChange<T, R>(
  refetch: QueryKey,
  change: (input: T) => Promise<R>,
  options?: Omit<UseMutationOptions<R, Error, T>, "mutationFn" | "onSettled">,
) {
  const queryClient = useQueryClient();
  return useMutation({
    ...options,
    mutationFn: change,
    onSettled: () => queryClient.invalidateQueries({ queryKey: refetch }),
  });
}
