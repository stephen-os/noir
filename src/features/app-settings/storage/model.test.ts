import { describe, expect, it } from "vitest";
import type { ColumnInfo } from "@/platform/ipc";
import { cellText, inputType, primaryKey, truncate } from "./model";

const column = (name: string, type_name: string, pk = false): ColumnInfo => ({
  cid: 0,
  name,
  type_name,
  notnull: false,
  dflt_value: null,
  pk,
});

describe("storage model", () => {
  it("shows cells as text", () => {
    expect(cellText(null)).toBe("NULL");
    expect(cellText({ a: 1 })).toBe('{"a":1}');
    expect(cellText(3)).toBe("3");
    expect(truncate("abcdef", 3)).toBe("abc…");
  });

  it("picks an input for a column's type", () => {
    expect(inputType(column("n", "INTEGER"))).toBe("number");
    expect(inputType(column("b", "BOOLEAN"))).toBe("checkbox");
    expect(inputType(column("t", "TEXT"))).toBe("text");
  });

  it("identifies a row by its primary key", () => {
    const columns = [column("id", "INTEGER", true), column("name", "TEXT")];
    expect(primaryKey(columns, { id: 7, name: "x" })).toEqual({ id: 7 });
  });
});
