import { useState, type FormEvent } from 'react';
import { getSupabaseBrowserClient } from '../../lib/supabase/browser';

export type ClientOrganization = {
  id: string;
  organization_id: string;
  name: string;
  registration_number: string | null;
  notes: string | null;
};

type Props = {
  tenantOrganizationId: string;
  initialValue?: ClientOrganization | null;
  onClose: () => void;
  onSaved: (organization: ClientOrganization) => void;
};

export function OrganizationFormModal({
  tenantOrganizationId,
  initialValue,
  onClose,
  onSaved,
}: Props) {
  const supabase = getSupabaseBrowserClient();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) {
      setError('Системийн мэдээлэл бэлэн биш байна. Дахин нэвтэрч оролдоно уу.');
      return;
    }

    const form = new FormData(event.currentTarget);
    const name = String(form.get('name') ?? '').trim();
    if (!name) {
      setError('Байгууллагын нэрийг оруулна уу.');
      return;
    }

    setSaving(true);
    setError('');
    const payload = {
      name,
      registration_number: String(form.get('registration_number') ?? '').trim() || null,
      notes: String(form.get('notes') ?? '').trim() || null,
    };
    const result = initialValue
      ? await supabase
          .from('clients')
          .update(payload)
          .eq('id', initialValue.id)
          .select('id, organization_id, name, registration_number, notes')
          .single()
      : await supabase
          .from('clients')
          .insert({ ...payload, organization_id: tenantOrganizationId })
          .select('id, organization_id, name, registration_number, notes')
          .single();

    if (result.error) {
      console.error('Байгууллага хадгалах хүсэлт бүтэлгүй:', result.error.message);
      setError('Байгууллага хадгалж чадсангүй. Эрх болон мэдээллээ шалгаад дахин оролдоно уу.');
      setSaving(false);
      return;
    }

    onSaved(result.data as ClientOrganization);
    setSaving(false);
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !saving) onClose();
    }}>
      <section className="form-modal" role="dialog" aria-modal="true" aria-labelledby="organization-modal-title">
        <div className="panel-header">
          <div>
            <p className="eyebrow">{initialValue ? 'Бүртгэл засах' : 'Шинэ бүртгэл'}</p>
            <h2 id="organization-modal-title">{initialValue ? 'Байгууллага засах' : 'Байгууллага нэмэх'}</h2>
          </div>
          <button type="button" className="text-button modal-close" onClick={onClose} disabled={saving}>Хаах</button>
        </div>
        <form className="modal-form" onSubmit={submit}>
          <label>
            Байгууллагын нэр <span className="required">*</span>
            <input name="name" required maxLength={200} defaultValue={initialValue?.name ?? ''} autoFocus />
          </label>
          <label>
            Регистрийн дугаар
            <input name="registration_number" maxLength={50} defaultValue={initialValue?.registration_number ?? ''} />
          </label>
          <label>
            Тайлбар
            <textarea name="notes" rows={3} defaultValue={initialValue?.notes ?? ''} />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="job-form-actions">
            <button type="button" className="secondary-button" onClick={onClose} disabled={saving}>Болих</button>
            <button className="primary-button" type="submit" disabled={saving}>
              {saving ? 'Хадгалж байна…' : initialValue ? 'Хадгалах' : 'Байгууллага нэмэх'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
