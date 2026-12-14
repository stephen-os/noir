import { useState } from "react";
import { Search } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { ICON_CATEGORIES, type IconItem } from "../icons";

/** Picks an agent's icon: categories, with a search by name. */
export function IconPicker({
  value,
  onSelect,
  onClose,
}: {
  value: string;
  onSelect: (name: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const categories = Object.entries(ICON_CATEGORIES)
    .map(([category, icons]): [string, readonly IconItem[]] => [
      category,
      icons.filter((i) => i.name.includes(q)),
    ])
    .filter(([, icons]) => icons.length > 0);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl max-h-[80vh] p-0">
        <DialogHeader className="px-6 py-4 border-b">
          <DialogTitle>Choose an icon</DialogTitle>
        </DialogHeader>
        <div className="px-6 py-3 border-b relative">
          <Search className="absolute left-9 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search icons…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-10"
            autoFocus
          />
        </div>
        <div className="h-[55vh] px-6 py-4 overflow-y-auto space-y-6">
          {categories.length === 0 && (
            <p className="text-sm text-muted-foreground text-center">No icons match “{query}”.</p>
          )}
          {categories.map(([category, icons]) => (
            <div key={category}>
              <h3 className="text-sm font-medium text-muted-foreground mb-3">{category}</h3>
              <div className="grid grid-cols-10 gap-2">
                {icons.map(({ name, icon: Icon }) => (
                  <button
                    key={name}
                    title={name}
                    onClick={() => {
                      onSelect(name);
                      onClose();
                    }}
                    className={cn(
                      "p-2.5 rounded-lg hover:bg-accent hover:text-accent-foreground",
                      value === name && "bg-primary/10 text-primary",
                    )}
                  >
                    <Icon className="h-5 w-5" />
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
