import {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  useId,
  type ReactNode,
} from "react";
import {
  Check,
  X,
  LoaderCircle,
  AlertCircle,
  ArrowUpRight,
  SearchX,
} from "lucide-react";
import { ApiError, requestMfaPrompt } from "./api";
import * as Dialog from "@radix-ui/react-dialog";
const ToastContext = createContext<(message: string, error?: boolean) => void>(
  () => {},
);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<
    { id: string; message: string; error: boolean }[]
  >([]);
  function notify(message: string, error = false) {
    const id = crypto.randomUUID();
    setItems((v) => [...v, { id, message, error }]);
    if (!error)
      setTimeout(() => setItems((v) => v.filter((x) => x.id !== id)), 5000);
  }
  return (
    <ToastContext.Provider value={notify}>
      {children}
      <div className="toasts" aria-live="polite">
        {items.map((t) => (
          <div className={`toast ${t.error ? "toast-error" : ""}`} key={t.id}>
            {t.error ? <AlertCircle size={18} /> : <Check size={18} />}
            <span>{t.message}</span>
            <button
              className="icon-button"
              aria-label="Dismiss notification"
              onClick={() => setItems((v) => v.filter((x) => x.id !== t.id))}
            >
              <X size={16} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
export const useToast = () => useContext(ToastContext);
export function Button({
  children,
  busy = false,
  variant = "",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  busy?: boolean;
  variant?: string;
}) {
  return (
    <button
      {...props}
      disabled={props.disabled || busy}
      className={`button ${variant} ${className}`}
      aria-busy={busy}
    >
      {busy ? <LoaderCircle className="spin" size={16} /> : null}
      {children}
    </button>
  );
}
export function Badge({
  children,
  tone = "",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return <span className={`badge ${tone}`}>{children}</span>;
}
export function StatusBadge({ status }: { status: string }) {
  return (
    <Badge
      tone={
        /Paid|Completed|Delivered|Selesai|Lengkap|won|Active/i.test(status) &&
        !/Partially|Belum/i.test(status)
          ? "success"
          : /Lost|Cancelled|Void|Rejected|Overdue/i.test(status)
            ? "danger"
            : /Progress|Review|Proposal|Warm|Partially|Menunggu/i.test(status)
              ? "warning"
              : ""
      }
    >
      {status}
    </Badge>
  );
}
export function Avatar({
  name,
  small = false,
}: {
  name: string;
  small?: boolean;
}) {
  return (
    <span className={`avatar ${small ? "small" : ""}`} title={name}>
      {name
        .split(" ")
        .map((x) => x[0])
        .slice(0, 2)
        .join("")
        .toUpperCase()}
    </span>
  );
}
export function Modal({
  title,
  description,
  children,
  onClose,
  wide = false,
  drawer = false,
  className = "",
  overlayClassName = "",
}: {
  title: string;
  description?: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
  drawer?: boolean;
  className?: string;
  overlayClassName?: string;
}) {
  const titleId = useId();
  const descriptionId = useId();
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className={`app-modal-overlay ${overlayClassName}`} />
        <Dialog.Content
          className={`app-modal ${drawer ? "drawer" : "modal"} ${wide ? "wide" : ""} ${className}`}
          aria-labelledby={titleId}
          aria-describedby={description ? descriptionId : undefined}
          onPointerDownOutside={(e) => {
            e.preventDefault();
            onClose();
          }}
          onEscapeKeyDown={(e) => {
            e.preventDefault();
            onClose();
          }}
        >
          <div className="dialog-head">
            <div>
              <Dialog.Title asChild>
                <h2 id={titleId}>{title}</h2>
              </Dialog.Title>
              {description && (
                <Dialog.Description asChild>
                  <p id={descriptionId}>{description}</p>
                </Dialog.Description>
              )}
            </div>
            <button
              className="icon-button"
              onClick={onClose}
              aria-label="Close dialog"
            >
              <X size={20} />
            </button>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
type ConfirmOptions = {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
};
const ConfirmContext = createContext<
  (options: ConfirmOptions) => Promise<boolean>
>(async () => false);
export const useConfirm = () => useContext(ConfirmContext);
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<
    (ConfirmOptions & { resolve: (value: boolean) => void }) | null
  >(null);
  const active = useRef<typeof pending>(null);
  function finish(value: boolean) {
    active.current?.resolve(value);
    active.current = null;
    setPending(null);
  }
  useEffect(() => () => active.current?.resolve(false), []);
  return (
    <ConfirmContext.Provider
      value={(options) =>
        new Promise((resolve) => {
          active.current?.resolve(false);
          const next = { ...options, resolve };
          active.current = next;
          setPending(next);
        })
      }
    >
      {children}
      {pending && (
        <Modal
          className="confirmation-dialog"
          title={pending.title}
          description={pending.message}
          onClose={() => finish(false)}
        >
          <div className="confirmation-actions">
            <Button variant="secondary" onClick={() => finish(false)}>
              Cancel
            </Button>
            <Button
              variant={pending.danger ? "danger" : ""}
              onClick={() => finish(true)}
            >
              {pending.confirmLabel || "Confirm"}
            </Button>
          </div>
        </Modal>
      )}
    </ConfirmContext.Provider>
  );
}
export function ErrorPanel({
  error,
  retry,
}: {
  error: unknown;
  retry?: () => void;
}) {
  const e = error as ApiError;
  return (
    <div className="error-panel" role="alert">
      <AlertCircle size={22} />
      <div>
        <strong>
          {e.code === "MFA_REQUIRED"
            ? "Two-factor authentication required"
            : e.message || "Unable to load data."}
        </strong>
        {e.requestId && <small>Ref: {e.requestId.slice(0, 8)}</small>}
        <div className="inline-actions">
          {retry && (
            <Button variant="secondary" onClick={retry}>
              Retry
            </Button>
          )}
          {["MFA_REQUIRED", "REAUTH_REQUIRED"].includes(e.code) && (
            <Button
              variant="secondary"
              onClick={async () => {
                const ok = await requestMfaPrompt(e.message);
                if (ok) retry?.();
              }}
            >
              Verify MFA <ArrowUpRight size={14} />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
export function FormError({ error }: { error: unknown }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error) ref.current?.focus();
  }, [error]);
  if (!error) return null;
  const e = error as ApiError;
  return (
    <div ref={ref} tabIndex={-1} className="form-error" role="alert">
      <strong>{e.message || "Please check your input."}</strong>
      {Object.entries(e.fields || {}).map(([key, message]) => (
        <a href={`#field-${key}`} key={key}>
          {message}
        </a>
      ))}
    </div>
  );
}
export function EmptyState({
  title = "No records found",
  description,
  action,
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="empty-icon">
        <SearchX size={26} />
      </span>
      <h3>{title}</h3>
      {description ? <p>{description}</p> : null}
      {action}
    </div>
  );
}
export function Skeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="skeleton-list" aria-label="Loading" aria-busy="true">
      {Array.from({ length: rows }, (_, i) => (
        <div className="skeleton-row" key={i}>
          <span />
          <span />
          <span />
        </div>
      ))}
    </div>
  );
}
export function useDebounce<T>(value: T, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setV(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return v;
}
