import { useEffect } from 'react';
import type { OverviewData } from '../../shared/types.ts';
import { LabMark, LinkButton, Page, PageHeader, Section, SourceLine, Vital, VitalGrid } from '../components/ne/index.ts';
import { prefetchTab, useOverview } from '../lib/data.ts';
import { dayMonthYear, fixed1, monthYear } from '../lib/format.ts';
import { TAB_LABEL, type TabId } from '../lib/ui-state.ts';
import { AgiRing } from './now/AgiRing.tsx';
import { Changes } from './now/Changes.tsx';
import { fmtHorizon, fmtLag, headline, lagStatus, lede, longDate, signed, when } from './now/copy.ts';
import { FrontierByLab } from './now/FrontierByLab.tsx';
import { PHONE, useMedia } from './now/useMedia.ts';

/**
 * Now: where we are on the road to AGI. One headline, the AGI ring with the 50 ASI indicators
 * (the page's one moment), four vitals, the frontier by lab, what changed and what to watch.
 * Reads only overview.json; ECharts loads lazily when the frontier chart nears the viewport.
 */
export default function NowTab() {
  const o = useOverview();
  const phone = useMedia(PHONE);
  useWarmSectionLinks();
  return (
    <Page>
      {/* Desktop: text column beside the ring. Phones: headline, ring, vitals (the left column's
          wrapper becomes `display: contents` so the ring can sit between its children). */}
      <section className="flex flex-col gap-4 lg:flex-row lg:items-center lg:gap-12">
        <div className="contents lg:flex lg:min-w-0 lg:flex-[1_1_560px] lg:flex-col lg:gap-8">
          <PageHeader
            className="order-1 [&>div]:gap-3 md:[&>div]:gap-5"
            size="display"
            live
            eyebrow={phone ? `Where we are · ${dayMonthYear(o.asOf)}` : `Where we are on the road to AGI · ${longDate(o.asOf)}`}
            title={headline(o)}
            lede={phone ? undefined : <span className="block max-w-[620px]">{lede(o)}</span>}
          />
          <div className="order-3 flex flex-col gap-3">
            <Vitals o={o} phone={phone} />
            {!phone && <SourceLine>Epoch AI (CC-BY) · METR · AI Futures Project · LifeArchitect.ai</SourceLine>}
          </div>
        </div>
        <div className="order-2 flex min-w-0 justify-center pt-1 lg:flex-[0_1_460px] lg:pt-0">
          {o.agi ? (
            <AgiRing value={o.agi.value} updated={monthYear(o.agi.lastUpdate)} items={o.asi} counts={o.vitals.asi} />
          ) : (
            <p className="t-small m-0 text-ink-3">The AGI countdown is missing from this build (alan.json).</p>
          )}
        </div>
      </section>

      <Section
        id="frontier"
        title="The frontier, by lab"
        lede={phone ? 'Best Epoch Capabilities Index score per lab, 2024 to today.' : 'Best Epoch Capabilities Index score each lab has published, as a step line.'}
        actions={
          phone ? undefined : (
            <LinkButton href="#trends" size="sm">
              Open in Trends →
            </LinkButton>
          )
        }
      >
        <FrontierByLab o={o} />
      </Section>

      <Changes o={o} />
    </Page>
  );
}

function Vitals({ o, phone }: { o: OverviewData; phone: boolean }) {
  const { eci, metr, lag, asi } = o.vitals;
  const ls = lag?.months != null ? lagStatus(lag.months, lag.atLeast) : null;
  return (
    <VitalGrid cols={2}>
      <Vital
        href="#trends"
        label="Frontier ECI"
        value={eci ? fixed1(eci.value) : '—'}
        sub={
          eci && (
            <>
              <LabMark group={eci.labGroup} /> {eci.model}
              {!phone && (
                <>
                  {' · '}
                  {when(eci.date, o.asOf)}
                  {eci.delta12m != null && (
                    <>
                      {' · '}
                      <span className="text-ink">{signed(eci.delta12m)}</span> in 12 months
                    </>
                  )}
                </>
              )}
            </>
          )
        }
      />
      <Vital
        href="#trends"
        label={phone ? 'METR horizon' : 'METR 50% time horizon'}
        value={metr ? fmtHorizon(metr.minutes) : '—'}
        sub={
          metr && (
            <>
              <LabMark group={metr.labGroup} /> {metr.model}
              {!phone && (
                <>
                  {' · '}
                  {when(metr.date, o.asOf, 'month')}
                  {metr.doublingMonths != null && (
                    <>
                      {' · '}doubling every <span className="text-ink">{fixed1(metr.doublingMonths)} mo</span>
                    </>
                  )}
                </>
              )}
            </>
          )
        }
      />
      <Vital
        href="#forecasts"
        label="Lag vs AI 2027"
        value={lag?.months != null ? fmtLag(lag.months, lag.atLeast) : '—'}
        sub={
          ls && (
            <>
              {ls.lead} <span className="text-ink">{ls.word}</span>
              {!phone && ` · median of ${lag!.counted} proxies`}
            </>
          )
        }
      />
      <Vital
        href="#log"
        label="ASI checklist"
        value={asi.achieved}
        unit={`/ ${asi.total}`}
        sub={
          phone ? (
            'achieved'
          ) : (
            <>
              achieved · <span className="text-ink">{asi.partial}</span> partial · {asi.none} not yet
            </>
          )
        }
      />
    </VitalGrid>
  );
}

/** Start loading a section's code and data when a link to it is hovered or focused. */
function useWarmSectionLinks() {
  useEffect(() => {
    const warm = (e: Event) => {
      const a = (e.target as Element | null)?.closest?.('a[href^="#"]');
      const id = a?.getAttribute('href')?.slice(1).split('?')[0];
      if (id && id !== 'now' && id in TAB_LABEL) prefetchTab(id as TabId);
    };
    document.addEventListener('pointerover', warm, { passive: true });
    document.addEventListener('focusin', warm);
    return () => {
      document.removeEventListener('pointerover', warm);
      document.removeEventListener('focusin', warm);
    };
  }, []);
}
