import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { X, CircleCheck, CircleAlert } from 'lucide-react';

export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function Empty({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty-mark">
        F<span>·</span>
      </div>
      <h3>{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  );
}
export function Notice({ children, warning = false }: { children: ReactNode; warning?: boolean }) {
  return (
    <div className={`notice ${warning ? 'warning' : ''}`}>
      {warning ? <CircleAlert size={20} /> : <CircleCheck size={20} />}
      <div>{children}</div>
    </div>
  );
}
export function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  // Native dialog supplies focus containment, Escape, inert background and focus restoration.
  const opened = useRef(false);
  return (
    <dialog
      ref={(node) => {
        if (node && !opened.current) {
          opened.current = true;
          node.showModal();
        }
      }}
      onCancel={onClose}
      onClose={onClose}
      aria-label={title}
    >
      <div className="modal-head">
        <h2>{title}</h2>
        <button className="icon-button" type="button" aria-label="Cerrar" onClick={onClose}>
          <X size={22} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function ActionForm({
  children,
  onSubmit,
  label = 'Guardar',
  className = '',
}: {
  children: ReactNode;
  onSubmit: () => Promise<void>;
  label?: string;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await onSubmit();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar. Inténtalo de nuevo.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className={`form ${className}`}>
      <fieldset disabled={busy}>{children}</fieldset>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <button className="button primary submit" disabled={busy} type="submit">
        {busy ? 'Guardando…' : label}
      </button>
    </form>
  );
}
