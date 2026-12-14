import { useState } from "react";
import { Loader2 } from "lucide-react";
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
import { Textarea } from "@/shared/ui/textarea";
import { cellText, truncate } from "./model";
import { useExecuteSql } from "./storage.queries";

/** Runs SQL against noir's database and shows the result or what it changed. */
export function SqlConsole({ onClose }: { onClose: () => void }) {
  const [sql, setSql] = useState("");
  const run = useExecuteSql();
  const result = run.data;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-4xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>SQL</DialogTitle>
          <DialogDescription>
            Runs directly against agents.db. Changes can't be undone.
          </DialogDescription>
        </DialogHeader>
        <Textarea
          value={sql}
          onChange={(e) => setSql(e.target.value)}
          placeholder="SELECT * FROM agents LIMIT 10;"
          className="font-mono text-sm h-32"
        />
        <InlineError error={run.error} className="text-sm" />
        {result &&
          (result.rows_affected != null ? (
            <p className="text-sm text-success">
              {result.rows_affected} row{result.rows_affected === 1 ? "" : "s"} changed.
              {result.last_insert_rowid != null &&
                ` Last inserted id: ${result.last_insert_rowid}.`}
            </p>
          ) : (
            <div className="border rounded-md overflow-auto max-h-96">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b bg-muted/50">
                    {result.columns.map((c) => (
                      <th key={c} className="px-2 py-1 text-left font-medium">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((row, i) => (
                    <tr key={i} className="border-b">
                      {row.map((cell, j) => (
                        <td key={j} className="px-2 py-1 font-mono" title={cellText(cell)}>
                          {truncate(cellText(cell), 60)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button disabled={run.isPending || !sql.trim()} onClick={() => run.mutate(sql)}>
            {run.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Run
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
