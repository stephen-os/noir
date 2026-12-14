import { ChevronLeft, ChevronRight, Edit3, Trash2 } from "lucide-react";
import type { TableData } from "@/platform/ipc";
import { Button } from "@/shared/ui/button";
import { cellText, truncate, type Row } from "./model";

/** A page of a table's rows, with edit and delete per row, and paging. */
export function TableBrowser({
  data,
  onEdit,
  onDelete,
  onPage,
}: {
  data: TableData;
  onEdit: (row: Row) => void;
  onDelete: (row: Row) => void;
  onPage: (page: number) => void;
}) {
  const first = (data.page - 1) * data.page_size + 1;
  const last = Math.min(data.page * data.page_size, data.total_rows);
  return (
    <div className="rounded-md border border-border overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b bg-muted/50">
              {data.columns.map((column) => (
                <th
                  key={column.name}
                  className="px-3 py-2 text-left font-medium text-muted-foreground"
                >
                  {column.name}
                  {column.pk && <span className="ml-1 text-[10px] text-primary">PK</span>}
                  <div className="text-[10px] font-normal">{column.type_name}</div>
                </th>
              ))}
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {data.rows.map((row, i) => (
              <tr key={i} className="border-b hover:bg-muted/25">
                {data.columns.map((column) => {
                  const text = cellText(row[column.name]);
                  return (
                    <td
                      key={column.name}
                      className="px-3 py-2 font-mono max-w-[220px] truncate"
                      title={text}
                    >
                      {truncate(text, 60)}
                    </td>
                  );
                })}
                <td className="px-3 py-2 text-right whitespace-nowrap">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6"
                    title="Edit"
                    onClick={() => onEdit(row)}
                  >
                    <Edit3 className="h-3 w-3" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 hover:text-destructive"
                    title="Delete"
                    onClick={() => onDelete(row)}
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data.total_pages > 1 && (
        <div className="flex items-center justify-between p-2 border-t text-xs text-muted-foreground">
          <span>
            {first}–{last} of {data.total_rows}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="h-7"
              disabled={data.page <= 1}
              onClick={() => onPage(data.page - 1)}
            >
              <ChevronLeft className="h-3 w-3" />
            </Button>
            <span>
              Page {data.page} of {data.total_pages}
            </span>
            <Button
              variant="outline"
              size="sm"
              className="h-7"
              disabled={data.page >= data.total_pages}
              onClick={() => onPage(data.page + 1)}
            >
              <ChevronRight className="h-3 w-3" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
