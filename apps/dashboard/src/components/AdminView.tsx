import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Plus, Scale, ShieldCheck, Wrench } from "lucide-react";
import { useState } from "react";
import { api } from "../api.js";

export function AdminView({ isAdmin }: { isAdmin: boolean }) {
  const qc = useQueryClient();
  const [calTargetId, setCalTargetId] = useState<number | null>(null);
  const [knownGrams, setKnownGrams] = useState("500");
  const [measuredRaw, setMeasuredRaw] = useState("210000");

  const [newProfName, setNewProfName] = useState("");
  const [newProfNominal, setNewProfNominal] = useState("500");
  const [newProfTare, setNewProfTare] = useState("30");
  const [newProfDensity, setNewProfDensity] = useState("1.005");
  const [formError, setFormError] = useState<string | null>(null);

  const devicesQ = useQuery({ queryKey: ["admin-devices"], queryFn: api.adminDevices, enabled: isAdmin });
  const profilesQ = useQuery({ queryKey: ["admin-profiles"], queryFn: api.adminProfiles, enabled: isAdmin });
  const usersQ = useQuery({ queryKey: ["admin-users"], queryFn: api.adminUsers, enabled: isAdmin });
  const auditQ = useQuery({ queryKey: ["admin-audit"], queryFn: api.adminAudit, enabled: isAdmin });

  if (!isAdmin) {
    return (
      <div className="ds-card p-8 text-center">
        <ShieldCheck className="mx-auto h-8 w-8 text-[var(--ds-text-subtle)]" />
        <h3 className="mt-2 text-base font-semibold">Administrator Role Required</h3>
        <p className="mt-1 text-sm text-[var(--ds-text-muted)]">
          Sign in with an admin account to manage devices, calibration factors, container profiles, users, and the audit log.
        </p>
      </div>
    );
  }

  async function saveCalibration() {
    if (!calTargetId) return;
    setFormError(null);
    const g = Number(knownGrams);
    const raw = Number(measuredRaw);
    if (!Number.isFinite(g) || g <= 0 || !Number.isFinite(raw) || raw <= 0) {
      setFormError("Reference grams and HX711 delta counts must be positive numbers.");
      return;
    }
    const factor = Math.round((raw / g) * 100) / 100;
    if (!Number.isFinite(factor) || factor <= 0 || factor > 10000) {
      setFormError("Computed calibration factor must be between 0 and 10000.");
      return;
    }
    try {
      await api.calibrateDevice(calTargetId, factor);
      setCalTargetId(null);
      await qc.invalidateQueries({ queryKey: ["admin-devices"] });
      await qc.invalidateQueries({ queryKey: ["admin-audit"] });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Calibration save failed");
    }
  }

  async function addProfile(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!newProfName.trim()) return;
    try {
      await api.createProfile({
        name: newProfName.trim(),
        nominalMl: Number(newProfNominal),
        emptyGrams: Number(newProfTare),
        densityGPerMl: Number(newProfDensity),
      });
      setNewProfName("");
      await qc.invalidateQueries({ queryKey: ["admin-profiles"] });
      await qc.invalidateQueries({ queryKey: ["profiles"] });
      await qc.invalidateQueries({ queryKey: ["admin-audit"] });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to create container profile");
    }
  }

  const now = Date.now();

  return (
    <div className="space-y-5">
      {formError && (
        <div role="alert" className="rounded-lg border border-[var(--ds-crit-border)]/50 bg-[var(--ds-crit-soft)] px-4 py-2 text-xs font-medium text-[var(--ds-crit)]">
          {formError}
        </div>
      )}
      {/* Devices & Calibration */}
      <div className="ds-card overflow-x-auto p-4">
        <div className="mb-3 flex items-center gap-2">
          <Wrench className="h-4 w-4 text-[var(--ds-accent)]" />
          <h3 className="text-sm font-semibold">Fleet Devices & Calibration Status</h3>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[var(--ds-border)] text-[10px] uppercase tracking-wider text-[var(--ds-text-subtle)]">
            <tr>
              <th className="py-2 pr-3">Serial</th>
              <th className="py-2 pr-3">Bed</th>
              <th className="py-2 pr-3">Firmware</th>
              <th className="py-2 pr-3">Cal Factor</th>
              <th className="py-2 pr-3">Last Calibrated</th>
              <th className="py-2 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--ds-border)]">
            {(devicesQ.data?.devices ?? []).map((d) => {
              const daysAgo = d.calibratedAt ? Math.floor((now - d.calibratedAt) / 86_400_000) : 999;
              const overdue = daysAgo > 90;
              return (
                <tr key={d.id}>
                  <td className="py-2 pr-3 font-mono font-semibold">{d.serial}</td>
                  <td className="py-2 pr-3">{d.bedLabel ?? "—"}</td>
                  <td className="py-2 pr-3 font-mono">{d.firmwareVersion}</td>
                  <td className="py-2 pr-3 font-mono ds-tabular">{d.calibrationFactor.toFixed(2)}</td>
                  <td className="py-2 pr-3">
                    {overdue ? (
                      <span className="inline-flex items-center gap-1 rounded bg-[var(--ds-warn-soft)] px-1.5 py-0.5 font-semibold text-[var(--ds-warn)]">
                        <AlertTriangle className="h-3 w-3" /> {daysAgo}d ago (Due)
                      </span>
                    ) : (
                      <span>{daysAgo}d ago</span>
                    )}
                  </td>
                  <td className="py-2 text-right">
                    <button
                      onClick={() => setCalTargetId(d.id)}
                      className="inline-flex items-center gap-1 rounded border border-[var(--ds-border)] px-2 py-1 hover:bg-[var(--ds-surface-muted)]"
                    >
                      <Scale className="h-3 w-3" /> Calibrate
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {calTargetId !== null && (
          <div className="mt-4 rounded-lg border border-[var(--ds-accent)]/40 bg-[var(--ds-accent-soft)] p-3 text-xs">
            <div className="font-semibold">Guided Calibration Wizard (Device #{calTargetId})</div>
            <p className="mt-0.5 text-[var(--ds-text-muted)]">
              1) Zero hook with no bag → 2) Hang reference weight → 3) Enter known mass and HX711 delta counts:
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <input value={knownGrams} onChange={(e) => setKnownGrams(e.target.value)} className="w-28 rounded border border-[var(--ds-border)] bg-[var(--ds-surface)] px-2 py-1 font-mono" placeholder="Grams" />
              <input value={measuredRaw} onChange={(e) => setMeasuredRaw(e.target.value)} className="w-36 rounded border border-[var(--ds-border)] bg-[var(--ds-surface)] px-2 py-1 font-mono" placeholder="HX711 delta" />
              <span className="font-mono text-[var(--ds-text-muted)]">
                → Factor: {(Number(measuredRaw) / Math.max(1, Number(knownGrams))).toFixed(2)}
              </span>
              <button onClick={() => void saveCalibration()} className="rounded bg-[var(--ds-accent)] px-3 py-1 font-semibold text-white">
                Save Factor
              </button>
              <button onClick={() => setCalTargetId(null)} className="rounded border border-[var(--ds-border)] px-2 py-1">
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Container Profiles */}
        <div className="ds-card p-4">
          <h3 className="mb-3 text-sm font-semibold">Container Tare Profiles</h3>
          <div className="space-y-1.5 text-xs">
            {(profilesQ.data?.profiles ?? []).map((p) => (
              <div key={p.id} className="flex items-center justify-between rounded-lg bg-[var(--ds-surface-muted)] px-3 py-2 ds-tabular">
                <span className="font-medium">{p.name}</span>
                <span className="font-mono text-[var(--ds-text-muted)]">
                  {p.nominalMl} mL · tare {p.emptyGrams} g · ρ {p.densityGPerMl}
                </span>
              </div>
            ))}
          </div>
          <form onSubmit={(e) => void addProfile(e)} className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-6">
            <input required value={newProfName} onChange={(e) => setNewProfName(e.target.value)} placeholder="Profile name" className="col-span-2 rounded border border-[var(--ds-border)] bg-[var(--ds-surface)] px-2 py-1.5" />
            <input type="number" min={1} max={3000} value={newProfNominal} onChange={(e) => setNewProfNominal(e.target.value)} placeholder="mL" className="rounded border border-[var(--ds-border)] bg-[var(--ds-surface)] px-2 py-1.5 font-mono" />
            <input type="number" min={0} max={1500} step="0.1" value={newProfTare} onChange={(e) => setNewProfTare(e.target.value)} placeholder="Tare g" className="rounded border border-[var(--ds-border)] bg-[var(--ds-surface)] px-2 py-1.5 font-mono" />
            <input type="number" min={0.8} max={1.5} step="0.001" value={newProfDensity} onChange={(e) => setNewProfDensity(e.target.value)} placeholder="ρ g/mL" className="rounded border border-[var(--ds-border)] bg-[var(--ds-surface)] px-2 py-1.5 font-mono" />
            <button type="submit" className="inline-flex items-center justify-center gap-1 rounded bg-[var(--ds-accent)] px-2 py-1.5 font-semibold text-white">
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          </form>
        </div>

        {/* Users */}
        <div className="ds-card p-4">
          <h3 className="mb-3 text-sm font-semibold">Station Users</h3>
          <div className="space-y-1.5 text-xs">
            {(usersQ.data?.users ?? []).map((u) => (
              <div key={u.id} className="flex items-center justify-between rounded-lg bg-[var(--ds-surface-muted)] px-3 py-2">
                <span className="font-mono font-semibold">{u.username}</span>
                <span className="rounded-full bg-[var(--ds-accent-soft)] px-2 py-0.5 text-[10px] font-semibold uppercase text-[var(--ds-accent)]">
                  {u.role}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Append-only Audit Log */}
      <div className="ds-card overflow-x-auto p-4">
        <h3 className="mb-3 text-sm font-semibold">Append-Only Audit Log</h3>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[var(--ds-border)] text-[10px] uppercase tracking-wider text-[var(--ds-text-subtle)]">
            <tr>
              <th className="py-2 pr-3">Time</th>
              <th className="py-2 pr-3">User</th>
              <th className="py-2 pr-3">Action</th>
              <th className="py-2">Detail</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--ds-border)]">
            {(auditQ.data?.entries ?? []).slice(0, 40).map((e) => (
              <tr key={e.id}>
                <td className="py-1.5 pr-3 font-mono text-[11px] ds-tabular">{new Date(e.at).toLocaleString()}</td>
                <td className="py-1.5 pr-3 font-mono">{e.username ?? "system"}</td>
                <td className="py-1.5 pr-3 font-mono text-[var(--ds-accent)]">{e.action}</td>
                <td className="py-1.5 text-[var(--ds-text-muted)]">{e.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
