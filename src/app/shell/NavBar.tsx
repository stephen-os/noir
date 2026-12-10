import { go, useNav } from "@/shared/navigation";
import { VIEWS, type ViewDef } from "../navigation";

/** One icon button per view in `group`, in registry order. */
export function NavBar({ group }: { group: ViewDef["group"] }) {
  const current = useNav((s) => s.current);
  return (
    <>
      {VIEWS.filter((v) => v.group === group).map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          onClick={(e) => {
            e.stopPropagation();
            go(id);
          }}
          title={label}
          className={`p-2 rounded-md transition-colors tauri-no-drag ${
            current === id
              ? "bg-accent text-foreground"
              : "text-muted-foreground hover:text-foreground hover:bg-accent/50"
          }`}
        >
          <Icon size={16} />
        </button>
      ))}
    </>
  );
}
