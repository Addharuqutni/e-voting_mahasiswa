"use client";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import Spinner from "./Spinner";

// Tombol tindakan destruktif dengan dialog konfirmasi native (<dialog>) dan
// feedback status/error dari server action.
export default function DangerAction({
  action,
  label,
  icon = "fa-trash",
  title,
  description,
  confirmLabel = "Ya, lanjutkan",
  disabled = false,
  variant = "outline",
}) {
  const dlg = useRef(null);
  const titleId = useId();
  const [notice, setNotice] = useState(null);
  const [dialogError, setDialogError] = useState(null);

  const [state, formAction, pending] = useActionState(async () => {
    const res = await action();
    return { ...(res ?? {}), _ts: Date.now() };
  }, null);

  useEffect(() => {
    if (!state) return;
    if (state.ok) {
      setDialogError(null);
      setNotice(state.ok);
      dlg.current?.close();
    } else if (state.error) {
      setDialogError(state.error);
    }
  }, [state]);

  const openDialog = () => {
    setDialogError(null);
    dlg.current?.showModal();
  };

  return (
    <div className="danger-action-wrap">
      <button
        type="button"
        className={variant === "solid" ? "btn-stop" : "btn-danger-outline"}
        disabled={disabled}
        onClick={openDialog}
      >
        <i className={`fas ${icon}`} aria-hidden="true" /> {label}
      </button>

      {notice && (
        <div className="alert alert-success py-2 px-3 mt-2 mb-0 small" role="status">
          {notice}
        </div>
      )}

      <dialog className="vote-dialog" ref={dlg} aria-labelledby={titleId}>
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title" id={titleId}>{title}</h5>
            <button
              type="button"
              className="close"
              disabled={pending}
              onClick={() => dlg.current?.close()}
              aria-label="Tutup"
            >
              <span aria-hidden="true">&times;</span>
            </button>
          </div>
          <div className="modal-body">
            <p className="mb-0">{description}</p>
            {dialogError && (
              <div className="alert alert-danger mt-3 mb-0 small" role="alert">
                {dialogError}
              </div>
            )}
          </div>
          <div className="modal-footer">
            <button
              type="button"
              className="btn-outline"
              disabled={pending}
              onClick={() => dlg.current?.close()}
            >
              Batal
            </button>
            <form action={formAction}>
              <button type="submit" className="btn-stop" disabled={pending} aria-busy={pending}>
                {pending && <Spinner />}
                {pending ? "Memproses..." : confirmLabel}
              </button>
            </form>
          </div>
        </div>
      </dialog>
    </div>
  );
}
