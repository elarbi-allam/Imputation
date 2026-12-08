"use client";

import { useMemo, useState } from "react";
import { Globe, Target, Ruler, CalendarDays, Power, Link as LinkIcon, Palette, Database, Smartphone, Trash2, RefreshCw } from "lucide-react";
import { useStore } from "@/lib/store";
import { useNav } from "@/lib/nav";
import { useNow } from "@/lib/hooks";
import { allTimezones, deviceTimezone, offsetLabel, timeOfDay } from "@/lib/time";
import { fmtHours, parseDuration } from "@/lib/format";
import { Button, Card, Input, Label, Segmented, Toggle, toast } from "../ui";
import { InstallButton } from "../install";

export function SettingsView() {
  const settings = useStore((s) => s.settings);
  const update = useStore((s) => s.updateSettings);
  const stats = useStore((s) => `${s.sessions.filter((x) => !x.deleted).length}|${s.activities.filter((x) => !x.deleted).length}|${s.log.length}`);
  const setSyncOpen = useNav((s) => s.setSyncOpen);
  const now = useNow(30_000);
  const device = deviceTimezone();
  const [tzQuery, setTzQuery] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  const zones = useMemo(() => allTimezones(), []);
  const filteredZones = useMemo(() => {
    const q = tzQuery.toLowerCase().replace(/\s+/g, "_");
    return q ? zones.filter((z) => z.toLowerCase().includes(q)).slice(0, 8) : [];
  }, [zones, tzQuery]);
  const [nSessions, nActs, nLog] = stats.split("|");

  return (
    <div className="space-y-5">
      <h1 className="text-lg font-semibold">Réglages</h1>

      <Section icon={<Globe size={16} />} title="Fuseau horaire">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface-2 p-3">
          <div>
            <div className="font-mono text-sm font-semibold">{settings.timezone}</div>
            <div className="text-xs text-muted">
              {offsetLabel(settings.timezone, now)} · il est {timeOfDay(now, settings.timezone)}
            </div>
          </div>
          {device !== settings.timezone && (
            <Button size="sm" variant="outline" onClick={() => update({ timezone: device })}>
              Utiliser celui de l&apos;appareil ({device})
            </Button>
          )}
        </div>
        <div className="relative mt-3">
          <Input value={tzQuery} onChange={(e) => setTzQuery(e.target.value)} placeholder="Rechercher un fuseau (Paris, Casablanca, New York…)" />
          {filteredZones.length > 0 && (
            <div className="absolute inset-x-0 top-12 z-10 overflow-hidden rounded-xl border border-line bg-surface shadow-lg">
              {filteredZones.map((z) => (
                <button
                  key={z}
                  onClick={() => {
                    update({ timezone: z });
                    setTzQuery("");
                    toast(`Fuseau : ${z}`);
                  }}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-surface-2"
                >
                  <span className="font-mono">{z}</span>
                  <span className="text-xs text-muted">
                    {offsetLabel(z, now)} · {timeOfDay(now, z)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
        <p className="mt-2 text-xs text-muted">
          Les journées, la timeline et les imputations sont calculées dans ce fuseau. Les données sont stockées en UTC : changer de fuseau ne modifie rien, seul l&apos;affichage change.
        </p>
      </Section>

      <Section icon={<Target size={16} />} title="Objectif journalier">
        <div className="flex items-center gap-3">
          <Input
            key={settings.targetMinutes}
            defaultValue={fmtHours(settings.targetMinutes)}
            onBlur={(e) => {
              const m = parseDuration(e.target.value);
              if (m && m > 0 && m <= 24 * 60) update({ targetMinutes: m });
              else e.target.value = fmtHours(settings.targetMinutes);
            }}
            className="w-24 text-right"
          />
          <span className="text-sm text-muted">heures à imputer par jour</span>
        </div>
      </Section>

      <Section icon={<CalendarDays size={16} />} title="Jours travaillés">
        <div className="flex flex-wrap gap-1.5">
          {["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"].map((l, i) => {
            const on = settings.workDays.includes(i);
            return (
              <button
                key={l}
                onClick={() =>
                  update({ workDays: on ? settings.workDays.filter((d) => d !== i) : [...settings.workDays, i].sort() })
                }
                className={`h-10 w-12 rounded-xl border text-sm font-medium transition ${
                  on ? "border-accent bg-accent/10 text-accent" : "border-line text-muted hover:text-fg"
                }`}
              >
                {l}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-muted">
          Les autres jours sont considérés comme repos : pas de rappel s&apos;ils sont vides. Pour un congé ou un jour férié, utilisez le statut du jour dans « Journée ».
        </p>
      </Section>

      <Section icon={<Power size={16} />} title="Fin de journée automatique">
        <Toggle
          checked={settings.autoStop}
          onChange={(v) => update({ autoStop: v })}
          label="Arrêter le chrono si j'oublie"
        />
        {settings.autoStop && (
          <div className="mt-3 flex items-center gap-3">
            <Input
              type="time"
              value={settings.autoStopTime}
              onChange={(e) => e.target.value && update({ autoStopTime: e.target.value })}
              className="w-32"
            />
            <span className="text-sm text-muted">heure d&apos;arrêt</span>
          </div>
        )}
        <p className="mt-2 text-xs text-muted">
          Une session encore ouverte à cette heure est clôturée à cette heure précise, même si l&apos;app était fermée. Si vous démarrez après cette heure (travail tardif), elle est clôturée à minuit.
        </p>
      </Section>

      <Section icon={<Ruler size={16} />} title="Arrondi des imputations">
        <Label>Pas d&apos;arrondi</Label>
        <Segmented
          value={String(settings.roundingMinutes)}
          onChange={(v) => update({ roundingMinutes: Number(v) })}
          options={[
            { value: "1", label: "Aucun" },
            { value: "5", label: "5 min" },
            { value: "10", label: "10 min" },
            { value: "15", label: "15 min" },
            { value: "30", label: "30 min" },
          ]}
        />
        <div className="mt-3">
          <Label>Mode</Label>
          <Segmented
            value={settings.roundingMode}
            onChange={(v) => update({ roundingMode: v })}
            options={[
              { value: "nearest", label: "Au plus proche" },
              { value: "up", label: "Au supérieur" },
            ]}
          />
        </div>
        <p className="mt-2 text-xs text-muted">
          Chaque activité est arrondie séparément. Vous pouvez toujours corriger chaque valeur à la main.
        </p>
      </Section>

      <Section icon={<LinkIcon size={16} />} title="Jira">
        <Label>URL de votre Jira (optionnel)</Label>
        <Input
          defaultValue={settings.jiraBaseUrl}
          placeholder="https://monentreprise.atlassian.net"
          onBlur={(e) => e.target.value !== settings.jiraBaseUrl && update({ jiraBaseUrl: e.target.value.trim() })}
        />
        <p className="mt-2 text-xs text-muted">Ajoute un lien direct vers chaque ticket dans l&apos;écran d&apos;imputation.</p>
      </Section>

      <Section icon={<Palette size={16} />} title="Apparence">
        <Segmented
          value={settings.theme}
          onChange={(v) => update({ theme: v })}
          options={[
            { value: "system", label: "Système" },
            { value: "light", label: "Clair" },
            { value: "dark", label: "Sombre" },
          ]}
        />
      </Section>

      <Section icon={<Database size={16} />} title="Données">
        <div className="mb-3 grid grid-cols-3 gap-2 text-center text-xs text-muted">
          <div className="rounded-xl bg-surface-2 p-2">
            <div className="text-base font-semibold text-fg">{nSessions}</div>entrées
          </div>
          <div className="rounded-xl bg-surface-2 p-2">
            <div className="text-base font-semibold text-fg">{nActs}</div>activités
          </div>
          <div className="rounded-xl bg-surface-2 p-2">
            <div className="text-base font-semibold text-fg">{nLog}</div>événements
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => setSyncOpen(true)}>
            <RefreshCw size={15} /> Importer / exporter
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              if (!confirmReset) return setConfirmReset(true);
              useStore.getState().resetAll();
              setConfirmReset(false);
              toast("Données effacées sur cet appareil");
            }}
          >
            <Trash2 size={15} /> {confirmReset ? "Confirmer : tout effacer" : "Tout effacer"}
          </Button>
        </div>
        <p className="mt-2 text-xs text-muted">
          Tout est stocké uniquement dans ce navigateur (aucun compte, aucun serveur). Exportez régulièrement le fichier JSON : c&apos;est votre sauvegarde.
        </p>
      </Section>

      <Section icon={<Smartphone size={16} />} title="Installer sur le téléphone">
        <ul className="space-y-1.5 text-sm text-muted">
          <li>
            <b className="text-fg">iPhone (Safari)</b> : bouton Partager → « Sur l&apos;écran d&apos;accueil ».
          </li>
          <li>
            <b className="text-fg">Android (Chrome)</b> : menu ⋮ → « Installer l&apos;application ».
          </li>
          <li>
            <b className="text-fg">Ordinateur (Chrome/Edge)</b> : icône d&apos;installation dans la barre d&apos;adresse.
          </li>
        </ul>
        <p className="mt-2 text-xs text-muted">L&apos;application fonctionne ensuite hors ligne.</p>
        <InstallButton className="mt-3" />
      </Section>

      <p className="pb-4 text-center text-[11px] text-muted">
        Raccourcis clavier : <kbd className="rounded border border-line px-1">/</kbd> rechercher ·{" "}
        <kbd className="rounded border border-line px-1">Espace</kbd> pause/reprendre ·{" "}
        <kbd className="rounded border border-line px-1">1</kbd>–<kbd className="rounded border border-line px-1">5</kbd> onglets ·{" "}
        <kbd className="rounded border border-line px-1">⌘Z</kbd> annuler
      </p>
    </div>
  );
}

function Section({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <span className="text-muted">{icon}</span>
        {title}
      </div>
      {children}
    </Card>
  );
}
