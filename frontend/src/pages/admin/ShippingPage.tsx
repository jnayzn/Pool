import { useId, useState, type FormEvent } from "react";
import { api } from "@/lib/api";
import { useApi } from "@/hooks/useApi";
import { formatTnd } from "@/lib/money";
import { useToast } from "@/components/ui/Toast";
import type { AdminGovernorate } from "@/components/admin/adminTypes";
import { fullErrorMessage, millimesToInput, readTnd } from "@/components/admin/format";
import { Badge, DataTable, EmptyState, ErrorBox, Notice, PageHeader, Spinner, TableSkeleton } from "@/components/admin/ui";

export default function ShippingPage() {
  const { data, error, loading, reload } = useApi<AdminGovernorate[]>("/api/admin/governorates");
  const missing = data?.filter((g) => g.shippingFeeMillimes === null).length ?? 0;

  return (
    <>
      <PageHeader title="Livraison" description="Frais et délais de livraison par gouvernorat." />
      <div className="mb-4">
        <Notice tone={missing > 0 ? "warning" : "info"}>
          Un frais <strong>vide</strong> signifie « aucun tarif configuré » : les clients de ce gouvernorat ne peuvent pas commander (la commande est bloquée
          avec un message explicatif). Saisissez <strong>0</strong> pour une livraison gratuite.
          {missing > 0 && <strong className="mt-1 block">{missing} gouvernorat(s) sans tarif actuellement.</strong>}
        </Notice>
      </div>
      {error && <ErrorBox message={error.message} onRetry={reload} />}
      {loading && !data && <TableSkeleton cols={4} rows={10} />}
      {data && data.length === 0 && <EmptyState title="Aucun gouvernorat" icon="truck" />}
      {data && data.length > 0 && (
        <DataTable caption="Tarifs de livraison par gouvernorat">
          <thead>
            <tr>
              <th>Gouvernorat</th>
              <th>Frais (DT)</th>
              <th>Délai indicatif</th>
              <th className="text-right">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {data.map((g) => (
              <GovernorateRow key={`${g.code}-${g.shippingFeeMillimes}-${g.leadTimeDays}`} gov={g} onSaved={reload} />
            ))}
          </tbody>
        </DataTable>
      )}
    </>
  );
}

function GovernorateRow({ gov, onSaved }: { gov: AdminGovernorate; onSaved: () => void }) {
  const [fee, setFee] = useState(millimesToInput(gov.shippingFeeMillimes));
  const [lead, setLead] = useState(gov.leadTimeDays ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const toast = useToast((s) => s.show);
  const uid = useId();
  const parsed = readTnd(fee);
  const dirty = fee !== millimesToInput(gov.shippingFeeMillimes) || lead !== (gov.leadTimeDays ?? "");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (parsed.error) return setErr(parsed.error);
    if (lead.length > 20) return setErr("Délai : 20 caractères maximum (ex. « 2-3 »).");
    setSaving(true);
    setErr(null);
    try {
      await api(`/api/admin/governorates/${encodeURIComponent(gov.code)}`, {
        method: "PATCH",
        json: { shippingFeeMillimes: parsed.value, leadTimeDays: lead.trim() },
      });
      toast(`${gov.name} : tarif enregistré.`);
      onSaved();
    } catch (e2) {
      setErr(fullErrorMessage(e2, { shippingFeeMillimes: "Frais", leadTimeDays: "Délai" }));
    } finally {
      setSaving(false);
    }
  }

  const formId = `${uid}-form`;
  return (
    <tr>
      <td>
        <span className="font-semibold text-navy">{gov.name}</span>
        <span className="ml-2 font-mono text-xs text-muted">{gov.code}</span>
        <div className="mt-1">
          {gov.shippingFeeMillimes === null ? (
            <Badge tone="danger">Aucun tarif — commandes bloquées</Badge>
          ) : (
            <Badge tone="success">{gov.shippingFeeMillimes === 0 ? "Gratuit" : formatTnd(gov.shippingFeeMillimes)}</Badge>
          )}
        </div>
        {err && (
          <p id={`${uid}-err`} role="alert" className="mt-1 text-xs font-semibold text-red-700">
            {err}
          </p>
        )}
      </td>
      <td>
        <form id={formId} onSubmit={submit} noValidate />
        <label htmlFor={`${uid}-fee`} className="sr-only">
          Frais de livraison pour {gov.name}, en DT (vide = aucun tarif)
        </label>
        <input
          id={`${uid}-fee`}
          form={formId}
          className="input w-32"
          inputMode="decimal"
          placeholder="Aucun tarif"
          value={fee}
          onChange={(e) => setFee(e.target.value)}
          aria-invalid={Boolean(err) || undefined}
          aria-describedby={err ? `${uid}-err` : undefined}
        />
      </td>
      <td>
        <label htmlFor={`${uid}-lead`} className="sr-only">
          Délai de livraison pour {gov.name}, en jours ouvrés
        </label>
        <div className="flex items-center gap-2">
          <input id={`${uid}-lead`} form={formId} className="input w-24" placeholder="ex. 2-3" value={lead} onChange={(e) => setLead(e.target.value)} />
          <span className="text-xs text-muted">jours ouvrés</span>
        </div>
      </td>
      <td className="text-right">
        <button type="submit" form={formId} className="btn-primary px-3 py-1.5 text-sm" disabled={!dirty || saving}>
          {saving && <Spinner />} Enregistrer
        </button>
      </td>
    </tr>
  );
}
