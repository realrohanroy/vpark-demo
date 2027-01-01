import { useState, type FormEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { UNITS, UNIT_TYPES, ordinal } from '../data/project';
import { useStore } from '../store';

/** Keyboard and screen-reader users start inside the dialog, not behind it. */
const focusOnOpen = (el: HTMLElement | null) => el?.focus();

export function EnquiryModal() {
  const { open, unitIdx, setOpen, addEnquiry } = useStore(
    useShallow((s) => ({ open: s.enquiryOpen, unitIdx: s.unitIdx, setOpen: s.setEnquiryOpen, addEnquiry: s.addEnquiry })),
  );
  const [sent, setSent] = useState(false);
  if (!open) return null;
  const u = unitIdx !== null ? UNITS[unitIdx] : null;

  const close = () => {
    setOpen(false);
    setSent(false);
  };

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    addEnquiry({
      unitId: u?.id ?? null,
      name: String(f.get('name') ?? '').trim(),
      phone: String(f.get('phone') ?? '').trim(),
      visitDate: String(f.get('visitDate') ?? ''),
      message: String(f.get('message') ?? '').trim(),
    });
    setSent(true);
  };

  return (
    <div className="modal-backdrop" onClick={close}>
      <div className="modal panel" role="dialog" aria-modal="true" aria-label="Book a site visit" tabIndex={-1} ref={focusOnOpen} onClick={(e) => e.stopPropagation()}>
        <button className="icon-btn modal-close" aria-label="Close" onClick={close}>
          ×
        </button>
        {sent ? (
          <div className="sent">
            <h2>Thank you</h2>
            <p>The sales team will call you to confirm the visit.</p>
            <p className="muted">Demo: the enquiry is saved in this browser and shows up in the Sales console.</p>
            <button className="btn primary" onClick={close}>
              Back to the project
            </button>
          </div>
        ) : (
          <form onSubmit={submit}>
            <div className="eyebrow">Book a site visit</div>
            <h2>{u ? `Flat ${u.id}` : 'V Park'}</h2>
            {u && (
              <p className="muted">
                {UNIT_TYPES[u.type].label} · {ordinal(u.floor)} floor · Block {u.tower}
              </p>
            )}
            <label>
              Full name
              <input name="name" required autoComplete="name" />
            </label>
            <label>
              Mobile number
              <input name="phone" required inputMode="tel" pattern="[0-9+ ]{10,14}" autoComplete="tel" />
            </label>
            <label>
              Preferred date
              <input name="visitDate" type="date" />
            </label>
            <label>
              Message (optional)
              <textarea name="message" rows={2} />
            </label>
            <button className="btn primary" type="submit">
              Request a site visit
            </button>
            <p className="muted small">Demo form: nothing is sent anywhere; it stays in this browser.</p>
          </form>
        )}
      </div>
    </div>
  );
}
