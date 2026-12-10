import { bagRoastDate, bagTitle, type Bag } from "../lib/bags";
import { BagArtwork } from "./BagArtwork";

export function BagListItem({ bag, title = bag ? bagTitle(bag) : "", detail }: {
  bag?: Bag;
  title?: string;
  detail?: string;
}) {
  const summary = detail ?? (bag ? [
    bag.name?.trim() ? [bag.roaster, bag.bean].filter(Boolean).join(" · ") : undefined,
    bagRoastDate(bag.roastDate)
  ].filter(Boolean).join(" · ") : "");

  return <>
    {bag && <BagArtwork bag={bag} lazy />}
    <span className="bag-list-text">
      <strong>{title}</strong>
      {summary && <small>{summary}</small>}
    </span>
  </>;
}
