import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { BENCH_GROUP_ORDER } from '../../shared/types.ts';
import { AKA_KIND_LABEL } from '../lib/aka.ts';
import { useCore, useScores } from '../lib/data.ts';
import { textMatch } from '../lib/filters.ts';
import { dayMonthYear, fixed1, fmtBench, fmtFlop, monthYear } from '../lib/format.ts';
import { LAB_NAME } from '../lib/labs.ts';
import { bestRecord } from '../lib/scores.ts';
import { openModel, useSelectedModel } from '../lib/ui-state.ts';
import { GROUP_LABEL } from '../lib/benchGroups.ts';
import { scoreIndex } from '../tabs/bench/hooks.ts';
import { MultiSelect } from './filters/Filters.tsx';
import { SearchInput } from './filters/SearchInput.tsx';
import { Aka } from './ne/Aka.tsx';
import { Tag } from './ne/Button.tsx';
import { EmptyState } from './ne/EmptyState.tsx';
import { LabMark } from './ne/LabMark.tsx';
import { SegmentedControl } from './ne/SegmentedControl.tsx';
import { Sheet } from './ne/Sheet.tsx';

/** The model sheet's code and data (core + scores) load only once a model is opened. */
export function ModelDrawer() {
  const id = useSelectedModel();
  // Stay mounted after the first open so the close transition still plays.
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (id) setArmed(true);
  }, [id]);
  return id || armed ? <ModelSheet id={id} /> : null;
}

type Prov = 'any' | 'independent' | 'lab';

const SOURCE_OPTIONS: { value: Prov; label: string }[] = [
  { value: 'any', label: 'Any source' },
  { value: 'independent', label: 'Independent' },
  { value: 'lab', label: 'Lab-reported' },
];

/**
 * One model: key facts, pre-train notes, the scaling vector it introduced, every score (best
 * per benchmark, with its source) and its sources. Opened from any section with openModel(id).
 * The lab name stays ink; the lab colour is on the mark only.
 */
function ModelSheet({ id }: { id: string | null }) {
  const core = useCore();
  const { records } = useScores();
  const idx = scoreIndex(records);
  // Keep showing the last model while the sheet slides out.
  const [lastId, setLastId] = useState(id);
  if (id && id !== lastId) setLastId(id);
  const model = core.models.find((m) => m.id === (id ?? lastId));
  const sv = model?.scalingVector ? core.scalingVectors.find((s) => s.id === model.scalingVector) : undefined;
  const parent = model?.variantOf ? core.models.find((m) => m.id === model.variantOf) : undefined;
  const mine = model ? idx.get(model.id) : undefined;

  // Per-model result filters (reset whenever another model opens).
  const [q, setQ] = useState('');
  const [prov, setProv] = useState<Prov>('any');
  const [groups, setGroups] = useState<string[]>([]);
  useEffect(() => {
    setQ('');
    setProv('any');
    setGroups([]);
  }, [id]);

  const scored = useMemo(() => (mine ? core.benchmarks.filter((b) => mine.has(b.id)) : []), [core.benchmarks, mine]);
  const nResults = scored.reduce((n, b) => n + mine!.get(b.id)!.length, 0);
  const groupOptions = BENCH_GROUP_ORDER.filter((g) => scored.some((b) => b.group === g)).map((g) => ({ value: g, label: GROUP_LABEL[g], count: scored.filter((b) => b.group === g).length }));

  if (!model) return <Sheet open={false} onClose={() => openModel(null)} />;

  const date = model.datePrecision === 'month' ? monthYear(model.released) : dayMonthYear(model.released);
  const description = [`Released ${date}`, model.status !== 'released' ? model.status : '', parent ? `variant of ${parent.name}` : ''].filter(Boolean).join(' · ');

  return (
    <Sheet open={!!id} onClose={() => openModel(null)} eyebrow={<LabMark group={model.labGroup} label={LAB_NAME[model.lab]} />} title={<>{model.name}<Aka list={model.aka} className="ml-2" /></>} description={description} width={560}>
      <div className="flex flex-col gap-6 pb-2">
        {(sv || model.tier === 'variant') && (
          <div className="flex flex-wrap gap-1.5">
            {sv && <Tag>scaling vector</Tag>}
            {model.tier === 'variant' && <Tag>variant</Tag>}
          </div>
        )}

        <dl className="m-0 grid grid-cols-2 border-t border-line">
          <Fact k="Epoch Capabilities Index" v={model.eci ? fixed1(model.eci.value) : '–'} sub={model.eci ? `range ${fixed1(model.eci.low)}–${fixed1(model.eci.high)}` : 'no score yet'} />
          <Fact k="Training compute" v={model.trainingFlop ? `${fmtFlop(model.trainingFlop)} FLOP` : '–'} sub={model.trainingFlop ? undefined : 'undisclosed'} />
          <Fact k="Parameters" v={model.params ?? '–'} sub={model.params ? undefined : 'undisclosed'} />
          <Fact k="Weights" v={model.openWeights ? 'Open' : model.openWeights === false ? 'Closed' : 'Undisclosed'} />
          {/* Pre-train appears once: the verdict and its note together, full width. */}
          <div className="col-span-2 border-b border-line py-3">
            <dt className="t-small text-ink-3">Pre-train</dt>
            <dd className="m-0 font-semibold text-ink">{model.pretrain === true ? 'New base model' : model.pretrain === false ? 'Existing base, post-trained' : 'Undisclosed'}</dd>
            {model.pretrainNote && <dd className="t-small m-0 mt-1 text-ink-2">{model.pretrainNote}</dd>}
          </div>
        </dl>

        {!!model.aka?.length && (
          <Block title="Internal names">
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {model.aka.map((a) => (
                <li key={a.name}>
                  <p className="m-0 flex flex-wrap items-baseline gap-x-2 text-ink">
                    <span className="font-semibold">{a.name}</span>
                    <span className="t-small text-ink-3">
                      {AKA_KIND_LABEL[a.kind]} · {a.status}
                    </span>
                  </p>
                  {a.note && <p className="t-small m-0 mt-0.5 text-ink-2">{a.note}</p>}
                  <a href={a.url} target="_blank" rel="noreferrer" className="hit t-small text-ink-2 underline decoration-line-2 underline-offset-2 hover:text-ink">
                    {a.source ?? 'Source'} ↗
                  </a>
                </li>
              ))}
            </ul>
          </Block>
        )}

        {sv && (
          <Block title="Scaling vector it introduced">
            <p className="m-0 font-semibold text-ink">{sv.name}</p>
            <p className="m-0 mt-1 text-ink-2">{sv.summary}</p>
            <p className="t-small m-0 mt-1 text-ink-3">
              {dayMonthYear(sv.date)}
              {sv.url && (
                <>
                  {' · '}
                  <a href={sv.url} target="_blank" rel="noreferrer" className="text-ink-2 underline decoration-line-2 underline-offset-2 hover:text-ink">
                    Source ↗
                  </a>
                </>
              )}
            </p>
          </Block>
        )}

        <Block title="Scores" hint={scored.length ? `${scored.length} benchmarks · ${nResults} results` : undefined}>
          {scored.length ? (
            <>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <SearchInput value={q} onChange={setQ} placeholder="Search this model’s benchmarks" className="w-full" />
                <SegmentedControl size="sm" label="Source" value={prov} onChange={setProv} options={SOURCE_OPTIONS} />
                {groupOptions.length > 1 && <MultiSelect label="Groups" options={groupOptions} value={groups} onChange={setGroups} align="end" />}
              </div>
              <ScoreList
                groups={BENCH_GROUP_ORDER.filter((g) => !groups.length || groups.includes(g)).flatMap((g) => {
                  const rows = scored.filter((b) => b.group === g && textMatch(`${b.name} ${b.short} ${b.description ?? ''}`, q) && (prov === 'any' || mine!.get(b.id)!.some((r) => r.prov === prov)));
                  return rows.length ? [{ g, rows }] : [];
                })}
                render={(b) => {
                  const list = mine!.get(b.id)!;
                  const r = bestRecord(list, b, { prov })!;
                  const meta = [r.prov === 'independent' ? 'independent' : 'lab-reported', r.source, r.tools ? 'with tools' : '', r.effort && r.effort !== 'unknown' ? `effort ${r.effort}` : '', list.length > 1 ? `${list.length} results` : ''].filter(Boolean).join(' · ');
                  return (
                    <li key={b.id} className="flex items-baseline justify-between gap-4 border-b border-line-soft py-2 last:border-b-0">
                      <span className="min-w-0">
                        <span className="block text-[14px] leading-5 text-ink">{b.name}</span>
                        <span className="block text-[12px] leading-4 text-ink-3">{meta}</span>
                      </span>
                      {r.url ? (
                        <a href={r.url} target="_blank" rel="noreferrer" title="Open the source" className="hit shrink-0 text-[14px] font-semibold leading-5 text-ink tnum hover:underline">
                          {fmtBench(r.v, b)}
                        </a>
                      ) : (
                        <span className="shrink-0 text-[14px] font-semibold leading-5 text-ink tnum">{fmtBench(r.v, b)}</span>
                      )}
                    </li>
                  );
                }}
                empty={
                  <EmptyState title="No benchmarks match" minHeight={120}>
                    Clear the search or pick another source.
                  </EmptyState>
                }
              />
            </>
          ) : (
            <EmptyState title="No published results yet" minHeight={120}>
              Nobody has published a benchmark number for this model. Nothing is imputed.
            </EmptyState>
          )}
        </Block>

        {!!model.sources?.length && (
          <Block title="Sources">
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {model.sources.map((s) => (
                <li key={s} className="min-w-0">
                  <a className="t-small block truncate text-ink-2 pointer-coarse:py-3 underline decoration-line-2 underline-offset-2 hover:text-ink" href={s} target="_blank" rel="noreferrer">
                    {s.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}
                  </a>
                </li>
              ))}
            </ul>
          </Block>
        )}
      </div>
    </Sheet>
  );
}

function Fact({ k, v, sub }: { k: string; v: ReactNode; sub?: string }) {
  return (
    <div className="border-b border-line py-3 odd:pr-4 even:border-l even:pl-4">
      <dt className="t-small text-ink-3">{k}</dt>
      <dd className={`m-0 text-ink ${typeof v === 'string' && v.length > 18 ? 't-small' : 'font-semibold tnum'}`}>{v}</dd>
      {sub && <dd className="m-0 text-[12px] leading-4 text-ink-3">{sub}</dd>}
    </div>
  );
}

function Block({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h3 className="t-small m-0 font-medium text-ink">{title}</h3>
        {hint && <span className="t-small text-ink-3">{hint}</span>}
      </div>
      {children}
    </section>
  );
}

function ScoreList<B extends { id: string }>({ groups, render, empty }: { groups: { g: (typeof BENCH_GROUP_ORDER)[number]; rows: B[] }[]; render: (b: B) => ReactNode; empty: ReactNode }) {
  if (!groups.length) return <>{empty}</>;
  return (
    <div className="flex flex-col gap-4">
      {groups.map(({ g, rows }) => (
        <div key={g}>
          <h4 className="t-small m-0 border-b border-line pb-1 font-normal text-ink-2">{GROUP_LABEL[g]}</h4>
          <ul className="m-0 list-none p-0">{rows.map(render)}</ul>
        </div>
      ))}
    </div>
  );
}
