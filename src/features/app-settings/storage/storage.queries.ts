import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ipc } from "@/platform/ipc";
import type { Row } from "./model";

const STORAGE = ["storage"];
export const PAGE_SIZE = 25;

/** The tables in noir's database (agents.db). */
export function useTables() {
  return useQuery({ queryKey: [...STORAGE, "tables"], queryFn: () => ipc.storageListTables() });
}

/** One page of a table's rows, matching `search`; the last page stays shown while the next loads. */
export function useTableRows(table: string, page: number, search: string) {
  return useQuery({
    queryKey: [...STORAGE, "rows", table, page, search],
    queryFn: () => ipc.storageReadTable(table, page, PAGE_SIZE, search || null),
    enabled: !!table,
    placeholderData: keepPreviousData,
  });
}

/** A change to the database, after which every table and page is read again. */
function useStorageChange<T, R>(change: (input: T) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSettled: () => queryClient.invalidateQueries({ queryKey: STORAGE }),
  });
}

export const useUpdateRow = (table: string) =>
  useStorageChange(({ key, values }: { key: Row; values: Row }) =>
    ipc.storageUpdateRow(table, key, values),
  );

export const useInsertRow = (table: string) =>
  useStorageChange((values: Row) => ipc.storageInsertRow(table, values));

export const useDeleteRow = (table: string) =>
  useStorageChange((key: Row) => ipc.storageDeleteRow(table, key));

export const useExecuteSql = () => useStorageChange((sql: string) => ipc.storageExecuteSql(sql));

export const useResetDatabase = () => useStorageChange(() => ipc.storageResetDatabase());
