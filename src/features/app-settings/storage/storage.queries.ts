import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ipc } from "@/platform/ipc";
import { useChange } from "@/shared/hooks/useChange";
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

// After any change to the database, every table and page is read again.

export const useUpdateRow = (table: string) =>
  useChange(STORAGE, ({ key, values }: { key: Row; values: Row }) =>
    ipc.storageUpdateRow(table, key, values),
  );

export const useInsertRow = (table: string) =>
  useChange(STORAGE, (values: Row) => ipc.storageInsertRow(table, values));

export const useDeleteRow = (table: string) =>
  useChange(STORAGE, (key: Row) => ipc.storageDeleteRow(table, key));

export const useExecuteSql = () => useChange(STORAGE, (sql: string) => ipc.storageExecuteSql(sql));

export const useResetDatabase = () => useChange(STORAGE, () => ipc.storageResetDatabase());
