import type { ColumnInfo, Value } from "@/platform/ipc";

export type Row = { [column: string]: Value };

/** A cell as text: NULL for null, JSON for objects. */
export function cellText(value: Value | undefined): string {
  if (value === null) return "NULL";
  if (value === undefined) return "";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

/** The text cut to `max` characters. */
export function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** The input a column's values are edited with. */
export function inputType(column: ColumnInfo): "number" | "checkbox" | "text" {
  const type = column.type_name.toUpperCase();
  if (/INT|REAL|FLOAT|DOUBLE/.test(type)) return "number";
  if (type.includes("BOOL")) return "checkbox";
  return "text";
}

/** A row's primary-key values, which identify it for an update or delete. */
export function primaryKey(columns: ColumnInfo[], row: Row): Row {
  return Object.fromEntries(columns.filter((c) => c.pk).map((c) => [c.name, row[c.name] ?? null]));
}
