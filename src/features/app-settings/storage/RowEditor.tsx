import { useState } from "react";
import { Loader2 } from "lucide-react";
import type { ColumnInfo } from "@/platform/ipc";
import { InlineError } from "@/shared/components/InlineError";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { inputType, type Row } from "./model";

/**
 * Edits a row, or fills in a new one (`row` null). Primary keys can't be edited.
 * A failed save keeps the dialog open with the error.
 */
export function RowEditor({
  table,
  columns,
  row,
  saving,
  error,
  onSave,
  onClose,
}: {
  table: string;
  columns: ColumnInfo[];
  row: Row | null;
  saving: boolean;
  error: Error | null;
  onSave: (values: Row) => void;
  onClose: () => void;
}) {
  const [values, setValues] = useState<Row>(() => row ?? {});
  const set = (name: string, value: Row[string]) => setValues((v) => ({ ...v, [name]: value }));
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{row ? "Edit row" : "New row"}</DialogTitle>
          <DialogDescription>In the {table} table.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {columns.map((column) => {
            const id = `row-${column.name}`;
            const locked = !!row && column.pk;
            const value = values[column.name];
            return (
              <div key={column.name} className="space-y-1.5">
                <Label htmlFor={id}>
                  {column.name}
                  {column.pk && (
                    <span className="text-xs text-muted-foreground ml-2">primary key</span>
                  )}
                  {!row && column.notnull && !column.pk && (
                    <span className="text-xs text-destructive ml-2">required</span>
                  )}
                </Label>
                {inputType(column) === "checkbox" ? (
                  <input
                    id={id}
                    type="checkbox"
                    checked={!!value}
                    disabled={locked}
                    onChange={(e) => set(column.name, e.target.checked)}
                    className="h-4 w-4"
                  />
                ) : (
                  <Input
                    id={id}
                    type={inputType(column)}
                    value={value === null || value === undefined ? "" : String(value)}
                    disabled={locked}
                    placeholder={column.dflt_value ?? "NULL"}
                    onChange={(e) => set(column.name, e.target.value)}
                  />
                )}
                <p className="text-xs text-muted-foreground">
                  {column.type_name}
                  {column.dflt_value && `, default ${column.dflt_value}`}
                </p>
              </div>
            );
          })}
        </div>
        <InlineError error={error} className="text-sm" />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={saving} onClick={() => onSave(values)}>
            {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            {row ? "Save" : "Insert"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
