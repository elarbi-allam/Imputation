"use client";

import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BarChart3 } from "lucide-react";
import { useStore } from "@/lib/store";
import { useActivityMap, useImputationMap, useNow, useTz } from "@/lib/hooks";
import { summarizeDay, imputationRows } from "@/lib/compute";
import { addDays, dayKey, daysBetween, formatDay, weekday, zonedParts } from "@/lib/time";
import { fmtDuration, fmtHours } from "@/lib/format";
import { KIND_META, type ActivityKind } from "@/lib/types";
import { useNav } from "@/lib/nav";
import { ActivityBadge, Card, Empty, SectionTitle, Segmented, Dot } from "../ui";

type Range = "7" | "30" | "month" | "90";

export function StatsView() {
  const tz = useTz();
  const now = useNow(60_000);
  const today = dayKey(now, tz);
  const [range, setRange] = useState<Range>("30");
  const sessions = useStore((s) => s.sessions);
  const settings = useStore((s) => s.settings);
  const acts = useActivityMap();
  const imps = useImputationMap();
  const openDay = useNav((s) => s.openDay);

  const from = range === "month" ? `${today.slice(0, 8)}01` : addDays(today, -(Number(range) - 1));

  const stats = useMemo(() => {
    const days = daysBetween(from, today);
    const daily = days.map((d) => ({ day: d, summary: summarizeDay(d, sessions, acts, tz, now) }));
    const worked = daily.filter((d) => d.summary.totalMs > 0);

    const byActivity = new Map<string, number>();
    const byKind = new Map<ActivityKind, number>();
    const hourBuckets = Array.from({ length: 24 }, () => ({ billable: 0, other: 0 }));
    let total = 0;
    let billable = 0;
    let switches = 0;
    let longest = { ms: 0, activityId: "", day: "" };
    let impRows = 0;
    let impDone = 0;
    let imputed = 0;

    for (const { day, summary } of daily) {
      total += summary.totalMs;
      billable += summary.billableMs;
      switches += Math.max(0, summary.segments.length - 1);
      for (const [id, ms] of summary.byActivity) {
        byActivity.set(id, (byActivity.get(id) ?? 0) + ms);
        const k = acts.get(id)?.kind ?? "other";
        byKind.set(k, (byKind.get(k) ?? 0) + ms);
      }
      for (const seg of summary.segments) {
        if (seg.ms > longest.ms && acts.get(seg.session.activityId)?.billable)
          longest = { ms: seg.ms, activityId: seg.session.activityId, day };
        // spread over hour buckets
        const isB = !!acts.get(seg.session.activityId)?.billable;
        let t = seg.start;
        while (t < seg.end) {
          const p = zonedParts(t, tz);
          const nextHour = t + (60 - p.mi) * 60000 - p.s * 1000;
          const e = Math.min(seg.end, nextHour);
          hourBuckets[p.h][isB ? "billable" : "other"] += e - t;
          t = e;
        }
      }
      const rows = imputationRows(day, summary, acts, imps, settings);
      for (const r of rows) {
        if (r.minutes <= 0) continue;
        impRows++;
        imputed += r.minutes;
        if (r.done) impDone++;
      }
    }

    const kindKeys = (Object.keys(KIND_META) as ActivityKind[]).filter((k) => byKind.has(k));
    const chart = daily.map(({ day, summary }) => {
      const row: Record<string, number | string> = {
        day,
        label: formatDay(day, days.length > 14 ? { day: "numeric", month: "numeric" } : { weekday: "short", day: "numeric" }),
      };
      for (const k of kindKeys) row[k] = 0;
      for (const [id, ms] of summary.byActivity) {
        const k = acts.get(id)?.kind ?? "other";
        row[k] = Math.round(((row[k] as number) + ms / 3600000) * 100) / 100;
      }
      return row;
    });

    const n = Math.max(1, worked.length);
    const hours = hourBuckets
      .map((b, h) => ({ h: `${h}h`, hour: h, billable: b.billable / n / 60000, other: b.other / n / 60000 }))
      .filter((x, i, arr) => {
        const first = arr.findIndex((y) => y.billable + y.other > 0.5);
        const last = arr.length - 1 - [...arr].reverse().findIndex((y) => y.billable + y.other > 0.5);
        return first >= 0 && i >= first && i <= last;
      });

    const weekdays = Array.from({ length: 7 }, () => ({ ms: 0, n: 0 }));
    for (const d of worked) {
      const w = weekday(d.day);
      weekdays[w].ms += d.summary.billableMs;
      weekdays[w].n++;
    }

    return {
      days,
      chart,
      kindKeys,
      total,
      billable,
      workedDays: worked.length,
      avgBillable: billable / n,
      switchesPerDay: switches / n,
      longest,
      byActivity: [...byActivity.entries()].sort((a, b) => b[1] - a[1]),
      byKind: kindKeys.map((k) => ({ kind: k, ms: byKind.get(k)! })).sort((a, b) => b.ms - a.ms),
      hours,
      impRows,
      impDone,
      imputed,
      weekdays: ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"]
        .map((l, i) => ({ l, h: weekdays[i].n ? weekdays[i].ms / weekdays[i].n / 3600000 : 0, n: weekdays[i].n }))
        .filter((x) => x.n > 0),
    };
  }, [from, today, sessions, acts, imps, settings, tz, now]);

  const targetH = settings.targetMinutes / 60;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold">Statistiques</h1>
        <Segmented
          value={range}
          onChange={setRange}
          options={[
            { value: "7", label: "7 j" },
            { value: "30", label: "30 j" },
            { value: "month", label: "Ce mois" },
            { value: "90", label: "90 j" },
          ]}
        />
      </div>

      {stats.total === 0 ? (
        <Card>
          <Empty icon={<BarChart3 size={20} />} title="Pas encore de données sur cette période">
            Commencez à suivre votre temps : les graphiques se construisent automatiquement.
          </Empty>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            <Kpi label="Total suivi" value={fmtDuration(stats.total)} />
            <Kpi label="À imputer" value={fmtDuration(stats.billable)} accent />
            <Kpi label="Jours travaillés" value={String(stats.workedDays)} />
            <Kpi
              label="Moyenne / jour"
              value={fmtDuration(stats.avgBillable)}
              sub={`objectif ${fmtHours(settings.targetMinutes)} h`}
            />
            <Kpi label="Changements / jour" value={stats.switchesPerDay.toFixed(1).replace(".", ",")} sub="changements de contexte" />
            <Kpi
              label="Saisi dans Jira"
              value={stats.impRows ? `${Math.round((stats.impDone / stats.impRows) * 100)} %` : "—"}
              sub={`${stats.impDone}/${stats.impRows} lignes`}
            />
          </div>

          <div>
            <SectionTitle>Heures par jour</SectionTitle>
            <Card className="p-3 pt-4">
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={stats.chart}
                    margin={{ left: -6, right: 8, top: 4 }}
                    onClick={(e) => {
                      const d = (e as unknown as { activePayload?: { payload: { day: string } }[] })?.activePayload?.[0]?.payload?.day;
                      if (d) openDay(d === today ? null : d);
                    }}
                  >
                    <CartesianGrid vertical={false} stroke="var(--line)" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--muted)" }} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={8} />
                    <YAxis tick={{ fontSize: 11, fill: "var(--muted)" }} tickLine={false} axisLine={false} width={42} unit="h" />
                    <Tooltip
                      cursor={{ fill: "var(--surface-2)" }}
                      content={<ChartTip />}
                    />
                    <ReferenceLine y={targetH} stroke="var(--accent)" strokeDasharray="4 4" />
                    {stats.kindKeys.map((k, i) => (
                      <Bar
                        isAnimationActive={false}
                        key={k}
                        dataKey={k}
                        stackId="a"
                        fill={KIND_META[k].color}
                        radius={i === stats.kindKeys.length - 1 ? [4, 4, 0, 0] : 0}
                        maxBarSize={36}
                        className="cursor-pointer"
                      />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-[11px] text-muted">
                {stats.kindKeys.map((k) => (
                  <span key={k} className="flex items-center gap-1.5">
                    <Dot color={KIND_META[k].color} className="h-2 w-2" /> {KIND_META[k].label}
                  </span>
                ))}
                <span className="flex items-center gap-1.5">
                  <span className="w-3 border-t border-dashed border-accent" /> Objectif
                </span>
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div>
              <SectionTitle>Top activités</SectionTitle>
              <Card className="space-y-3 p-4">
                {stats.byActivity.slice(0, 10).map(([id, ms]) => (
                  <div key={id}>
                    <div className="mb-1 flex items-center justify-between gap-2 text-sm">
                      <ActivityBadge activity={acts.get(id)} className="min-w-0" />
                      <span className="tabular shrink-0 text-xs text-muted">
                        {fmtDuration(ms)} · {Math.round((ms / stats.total) * 100)} %
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${(ms / stats.byActivity[0][1]) * 100}%`, background: acts.get(id)?.color }}
                      />
                    </div>
                  </div>
                ))}
                {stats.byActivity.length > 10 && (
                  <p className="text-xs text-muted">+ {stats.byActivity.length - 10} autres activités</p>
                )}
              </Card>
            </div>

            <div>
              <SectionTitle>Par type d&apos;activité</SectionTitle>
              <Card className="flex items-center gap-4 p-4">
                <div className="h-32 w-32 shrink-0 sm:h-44 sm:w-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie isAnimationActive={false} data={stats.byKind} dataKey="ms" nameKey="kind" innerRadius="62%" outerRadius="100%" paddingAngle={2} stroke="none">
                        {stats.byKind.map((k) => (
                          <Cell key={k.kind} fill={KIND_META[k.kind].color} />
                        ))}
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="flex-1 space-y-2">
                  {stats.byKind.map((k) => (
                    <div key={k.kind} className="flex items-center gap-2 text-sm">
                      <Dot color={KIND_META[k.kind].color} />
                      <span className="min-w-0 flex-1 truncate">{KIND_META[k.kind].label}</span>
                      <span className="tabular whitespace-nowrap text-xs text-muted">{fmtDuration(k.ms)}</span>
                      <span className="tabular w-9 text-right text-xs font-medium">{Math.round((k.ms / stats.total) * 100)}%</span>
                    </div>
                  ))}
                </div>
              </Card>
            </div>

            <div>
              <SectionTitle>Rythme moyen dans la journée</SectionTitle>
              <Card className="p-3 pt-4">
                <div className="h-48">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={stats.hours} margin={{ left: -6, right: 8, top: 4 }}>
                      <CartesianGrid vertical={false} stroke="var(--line)" />
                      <XAxis dataKey="h" tick={{ fontSize: 11, fill: "var(--muted)" }} tickLine={false} axisLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: "var(--muted)" }} tickLine={false} axisLine={false} unit="m" width={42} domain={[0, 60]} />
                      <Tooltip
                        cursor={{ fill: "var(--surface-2)" }}
                        formatter={(v, name) => [`${Math.round(Number(v))} min`, name === "billable" ? "À imputer" : "Autres"]}
                        contentStyle={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 12, fontSize: 12 }}
                      />
                      <Bar isAnimationActive={false} dataKey="billable" stackId="h" fill="var(--accent)" maxBarSize={28} />
                      <Bar isAnimationActive={false} dataKey="other" stackId="h" fill="#f59e0b" radius={[4, 4, 0, 0]} maxBarSize={28} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <p className="mt-1 text-center text-[11px] text-muted">Minutes moyennes par tranche horaire (jours travaillés)</p>
              </Card>
            </div>

            <div>
              <SectionTitle>Faits marquants</SectionTitle>
              <Card className="divide-y divide-line">
                <Fact label="Plus longue session de focus">
                  {stats.longest.ms ? (
                    <button onClick={() => openDay(stats.longest.day)} className="text-right hover:underline">
                      <span className="tabular font-semibold">{fmtDuration(stats.longest.ms)}</span>
                      <span className="block text-[11px] text-muted">
                        {acts.get(stats.longest.activityId)?.key ?? acts.get(stats.longest.activityId)?.name} ·{" "}
                        {formatDay(stats.longest.day, { day: "numeric", month: "short" })}
                      </span>
                    </button>
                  ) : (
                    "—"
                  )}
                </Fact>
                <Fact label="Temps imputé (arrondi)">
                  <span className="tabular font-semibold">{fmtHours(stats.imputed)} h</span>
                </Fact>
                <Fact label="Tickets distincts">
                  <span className="tabular font-semibold">
                    {stats.byActivity.filter(([id]) => acts.get(id)?.kind === "ticket").length}
                  </span>
                </Fact>
                {stats.weekdays.map((w) => (
                  <Fact key={w.l} label={`Moyenne le ${w.l.toLowerCase()}.`}>
                    <span className="tabular">{w.h.toFixed(1).replace(".", ",")} h</span>
                  </Fact>
                ))}
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function Kpi({ label, value, sub, accent }: { label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <Card className="p-3.5">
      <div className="text-[11px] text-muted">{label}</div>
      <div className={`tabular mt-0.5 text-xl font-semibold ${accent ? "text-accent" : ""}`}>{value}</div>
      {sub && <div className="mt-0.5 text-[10px] text-muted">{sub}</div>}
    </Card>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
      <span className="text-muted">{label}</span>
      {children}
    </div>
  );
}

function ChartTip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: { dataKey: string; value: number; color: string }[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  const items = payload.filter((p) => p.value > 0);
  const total = items.reduce((s, p) => s + p.value, 0);
  return (
    <div className="rounded-xl border border-line bg-surface px-3 py-2 text-xs shadow-lg">
      <div className="mb-1 font-semibold">{label}</div>
      {items.map((p) => (
        <div key={p.dataKey} className="flex items-center gap-2">
          <Dot color={p.color} className="h-2 w-2" />
          <span className="flex-1">{KIND_META[p.dataKey as ActivityKind]?.label}</span>
          <span className="tabular">{fmtDuration(p.value * 3600000)}</span>
        </div>
      ))}
      <div className="mt-1 border-t border-line pt-1 text-right font-semibold tabular">{fmtDuration(total * 3600000)}</div>
    </div>
  );
}
