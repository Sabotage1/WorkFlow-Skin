import { Bean, Coffee, Flower2, Leaf, Mountain } from "lucide-react";
import type { BagAppearance } from "../lib/bags";

const icons = { bean: Bean, cup: Coffee, leaf: Leaf, flower: Flower2, mountain: Mountain };

export function BagArtwork({ bag }: { bag: BagAppearance }) {
  const Icon = icons[bag.icon ?? "bean"];
  return <span className="bag-artwork" aria-hidden="true">
    {bag.photo ? <img src={bag.photo} alt="" /> : <Icon size={22} />}
  </span>;
}
