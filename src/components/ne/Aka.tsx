import { akaLabel, akaTitle, primaryAka, type Aka as AkaName } from '../../lib/aka.ts';

/** A model's internal name, quietly beside its consumer name ("Claude Mythos 5.2  Model 3").
 *  Renders nothing when there isn't one. The evidence is in the model sheet. */
export function Aka({ list, className = '' }: { list?: readonly AkaName[]; className?: string }) {
  const a = primaryAka(list);
  if (!a) return null;
  return (
    <span title={akaTitle(list!)} className={`text-[13px] font-normal text-ink-3 ${className}`}>
      <span className="sr-only">, also known as </span>
      {akaLabel(a)}
    </span>
  );
}
