import { ArrowDown, ArrowUp } from "lucide-react";
import { MAIN_MENU_ITEM_LABELS, NAVIGATION_ITEMS, type MenuLayout, type NavigationItemId } from "../state/skinSettings";

const destinations = { main: "Main menu", more: "More", hidden: "Hidden" } as const;
type Placement = keyof typeof destinations;

export function MenuLayoutEditor({ value, onChange }: { value: MenuLayout; onChange: (value: MenuLayout) => void }) {
  const hidden = NAVIGATION_ITEMS.filter((item) => !value.main.includes(item) && !value.more.includes(item));
  const groups = { ...value, hidden };

  const place = (item: NavigationItemId, destination: Placement) => {
    const next = { main: value.main.filter((id) => id !== item), more: value.more.filter((id) => id !== item) };
    if (destination !== "hidden") next[destination].push(item);
    onChange(next);
  };

  const move = (group: keyof MenuLayout, index: number, offset: number) => {
    const items = [...value[group]];
    const destination = index + offset;
    [items[index], items[destination]] = [items[destination], items[index]];
    onChange({ ...value, [group]: items });
  };

  return (
    <details className="list-row settings-update-row menu-layout-editor">
      <summary>Menu layout</summary>
      {(Object.keys(destinations) as Placement[]).map((group) => (
        groups[group].length > 0 && <fieldset key={group}>
          <legend>{destinations[group]}</legend>
          <ol>
            {groups[group].map((item, index, items) => {
              const label = MAIN_MENU_ITEM_LABELS[item];
              return <li key={item}>
                <strong>{label}</strong>
                <select aria-label={`${label} placement`} value={group}
                  onChange={(event) => place(item, event.target.value as Placement)}>
                  <option value="main">Main menu</option>
                  <option value="more">More</option>
                  {item !== "settings" && <option value="hidden">Hidden</option>}
                </select>
                {group !== "hidden" && <div className="menu-layout-order">
                  <button type="button" className="ghost-button" aria-label={`Move ${label} up`}
                    disabled={index === 0} onClick={() => move(group, index, -1)}><ArrowUp size={16} aria-hidden="true" /></button>
                  <button type="button" className="ghost-button" aria-label={`Move ${label} down`}
                    disabled={index === items.length - 1} onClick={() => move(group, index, 1)}><ArrowDown size={16} aria-hidden="true" /></button>
                </div>}
              </li>;
            })}
          </ol>
        </fieldset>
      ))}
    </details>
  );
}
