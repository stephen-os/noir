import { useState } from "react";
import { Plus, RefreshCw, Search, Terminal } from "lucide-react";
import { ConfirmDialog, type Confirmation } from "@/shared/components/ConfirmDialog";
import { EmptyState } from "@/shared/components/EmptyState";
import { ErrorState } from "@/shared/components/ErrorState";
import { LoadingState } from "@/shared/components/LoadingState";
import { Section } from "@/shared/components/Section";
import { useDebounce } from "@/shared/hooks/useDebounce";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { primaryKey, type Row } from "./model";
import { RowEditor } from "./RowEditor";
import { SqlConsole } from "./SqlConsole";
import {
  useDeleteRow,
  useInsertRow,
  useResetDatabase,
  useTableRows,
  useTables,
  useUpdateRow,
} from "./storage.queries";
import { TableBrowser } from "./TableBrowser";

/** noir's database (agents.db): browse and edit its tables, run SQL, or reset it. */
export function StorageSection() {
  const tables = useTables();
  const [picked, setPicked] = useState("");
  const table = picked || tables.data?.[0]?.name || "";
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  const search = useDebounce(query.trim(), 300);
  const rows = useTableRows(table, page, search);
  const [editing, setEditing] = useState<{ row: Row | null } | null>(null);
  const [sqlOpen, setSqlOpen] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const update = useUpdateRow(table);
  const insert = useInsertRow(table);
  const remove = useDeleteRow(table);
  const reset = useResetDatabase();
  const columns = rows.data?.columns ?? [];
  const failure = remove.error ?? reset.error;

  const askDelete = (row: Row) =>
    setConfirmation({
      title: "Delete this row?",
      description: `From ${table}. This can't be undone.`,
      confirmLabel: "Delete",
      onConfirm: () => remove.mutate(primaryKey(columns, row)),
    });
  const askReset = () =>
    setConfirmation({
      title: "Reset the database?",
      description:
        "Every saved agent and run is deleted and the tables are recreated empty. This can't be undone.",
      confirmLabel: "Reset",
      onConfirm: () => {
        setPicked("");
        reset.mutate();
      },
    });
  const openEditor = (row: Row | null) => {
    update.reset();
    insert.reset();
    setEditing({ row });
  };
  const saveRow = (values: Row) => {
    const done = { onSuccess: () => setEditing(null) };
    if (editing?.row) update.mutate({ key: primaryKey(columns, editing.row), values }, done);
    else insert.mutate(values, done);
  };

  return (
    <Section
      title="Saved-agents database"
      description="agents.db, where saved agents and their runs are kept."
      actions={
        <>
          <Button variant="outline" size="sm" onClick={() => setSqlOpen(true)}>
            <Terminal className="h-3.5 w-3.5 mr-1.5" /> SQL
          </Button>
          <Button variant="destructive" size="sm" onClick={askReset}>
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" /> Reset
          </Button>
        </>
      }
    >
      {tables.error ? (
        <ErrorState
          title="Couldn't read the database"
          error={tables.error}
          onRetry={tables.refetch}
        />
      ) : !tables.data ? (
        <LoadingState />
      ) : tables.data.length === 0 ? (
        <EmptyState title="No tables" />
      ) : (
        <>
          <div className="flex items-center gap-2">
            <Select
              value={table}
              onValueChange={(t) => {
                setPicked(t);
                setPage(1);
              }}
            >
              <SelectTrigger className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {tables.data.map((t) => (
                  <SelectItem key={t.name} value={t.name}>
                    {t.name} ({t.row_count})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                placeholder="Search this table…"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                className="pl-8"
              />
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={!rows.data}
              onClick={() => openEditor(null)}
            >
              <Plus className="h-3.5 w-3.5 mr-1.5" /> New row
            </Button>
          </div>
          {failure && <p className="text-sm text-destructive">{failure.message}</p>}
          {rows.error ? (
            <ErrorState
              title="Couldn't read this table"
              error={rows.error}
              onRetry={rows.refetch}
            />
          ) : !rows.data ? (
            <LoadingState />
          ) : rows.data.rows.length === 0 ? (
            <EmptyState title={search ? "No rows match" : "No rows"} />
          ) : (
            <TableBrowser
              data={rows.data}
              onEdit={openEditor}
              onDelete={askDelete}
              onPage={setPage}
            />
          )}
        </>
      )}

      {editing && (
        <RowEditor
          table={table}
          columns={columns}
          row={editing.row}
          saving={update.isPending || insert.isPending}
          error={editing.row ? update.error : insert.error}
          onSave={saveRow}
          onClose={() => setEditing(null)}
        />
      )}
      {sqlOpen && <SqlConsole onClose={() => setSqlOpen(false)} />}
      <ConfirmDialog confirmation={confirmation} onClose={() => setConfirmation(null)} />
    </Section>
  );
}
