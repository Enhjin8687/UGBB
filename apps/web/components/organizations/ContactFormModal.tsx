import { useState, type FormEvent } from 'react';
import { getSupabaseBrowserClient } from '../../lib/supabase/browser';

export type ClientContact = {
  id: string;
  organization_id: string;
  client_id: string;
  name: string;
  phone: string | null;
  email: string | null;
  notes: string | null;
};

type Props = {
  tenantOrganizationId: string;
  clientId: string;
  initialValue?: ClientContact | null;
  onClose: () => void;
  onSaved: (contact: ClientContact) => void;
};

export function ContactFormModal({
  tenantOrganizationId,
  clientId,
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
      setError('Харилцах хүний нэрийг оруулна уу.');
      return;
    }

    setSaving(true);
    setError('');
    const payload = {
      name,
      phone: String(form.get('phone') ?? '').trim() || null,
      email: String(form.get('email') ?? '').trim() || null,
      notes: String(form.get('notes') ?? '').trim() || null,
    };
    const result = initialValue
      ? await supabase
          .from('client_contacts')
          .update(payload)
          .eq('id', initialValue.id)
          .select('id, organization_id, client_id, name, phone, email, notes')
          .single()
      : await supabase
          .from('client_contacts')
          .insert({ ...payload, organization_id: tenantOrganizationId, client_id: clientId })
          .select('id, organization_id, client_id, name, phone, email, notes')
          .single();

    if (result.error) {
      console.error('Харилцах хүн хадгалах хүсэлт бүтэлгүй:', result.error.message);
      setError('Харилцах хүн хадгалж чадсангүй. Эрх болон мэдээллээ шалгаад дахин оролдоно уу.');
      setSaving(false);
      return;
    }

    onSaved(result.data as ClientContact);
    setSaving(false);
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !saving) onClose();
    }}>
      <section className="form-modal" role="dialog" aria-modal="true" aria-labelledby="contact-modal-title">
        <div className="panel-header">
          <div>
            <p className="eyebrow">{initialValue ? 'Бүртгэл засах' : 'Шинэ бүртгэл'}</p>
            <h2 id="contact-modal-title">{initialValue ? 'Харилцах хүн засах' : 'Харилцах хүн нэмэх'}</h2>
          </div>
          <button type="button" className="text-button modal-close" onClick={onClose} disabled={saving}>Хаах</button>
        </div>
        <form className="modal-form" onSubmit={submit}>
          <label>
            Нэр <span className="required">*</span>
            <input name="name" required maxLength={200} defaultValue={initialValue?.name ?? ''} autoFocus />
          </label>
          <label>
            Утас
            <input name="phone" type="tel" maxLength={40} defaultValue={initialValue?.phone ?? ''} />
          </label>
          <label>
            Имэйл
            <input name="email" type="email" maxLength={254} defaultValue={initialValue?.email ?? ''} />
          </label>
          <label>
            Тайлбар
            <textarea name="notes" rows={3} defaultValue={initialValue?.notes ?? ''} />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="job-form-actions">
            <button type="button" className="secondary-button" onClick={onClose} disabled={saving}>Болих</button>
            <button className="primary-button" type="submit" disabled={saving}>
              {saving ? 'Хадгалж байна…' : initialValue ? 'Хадгалах' : 'Хүн нэмэх'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
