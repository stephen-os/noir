import type { ComponentProps, ReactNode } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { EmptyState } from "./EmptyState";
import { ErrorState } from "./ErrorState";
import { LoadingState } from "./LoadingState";

/**
 * A query's data, or what stands in for it: "Loading…" until it first arrives,
 * the error with a retry if that failed, and `empty` when `isEmpty` says
 * there's nothing to show. Data already on screen stays if a refetch fails.
 */
export function QueryState<T>({
  query,
  errorTitle,
  loadingLabel,
  isEmpty,
  empty,
  children,
}: {
  query: Pick<UseQueryResult<T>, "data" | "error" | "refetch">;
  errorTitle: string;
  loadingLabel?: string;
  isEmpty?: (data: T) => boolean;
  empty?: ComponentProps<typeof EmptyState>;
  children: (data: T) => ReactNode;
}) {
  if (query.data === undefined) {
    if (query.error) {
      return (
        <ErrorState title={errorTitle} error={query.error} onRetry={() => void query.refetch()} />
      );
    }
    return <LoadingState label={loadingLabel} />;
  }
  if (empty && isEmpty?.(query.data)) return <EmptyState {...empty} />;
  return <>{children(query.data)}</>;
}
