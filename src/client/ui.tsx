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
export function WhatsAppIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2Z"
        fill="#25D366"
      />
      <path
        d="M17.47 15.9c-.23.64-1.33 1.23-1.85 1.31-.48.07-1.08.1-1.74-.11-.4-.13-.91-.3-1.57-.58-2.76-1.19-4.56-3.97-4.7-4.15-.14-.19-1.12-1.49-1.12-2.85 0-1.36.71-2.02.96-2.3.25-.27.55-.34.73-.34.18 0 .37 0 .53.01.17.01.4-.06.63.48.23.56.79 1.92.86 2.06.07.14.12.3.02.49-.09.18-.14.3-.28.46-.14.16-.29.36-.42.48-.14.14-.28.29-.12.57.16.28.72 1.19 1.55 1.93 1.07.95 1.97 1.25 2.25 1.39.28.14.44.12.6-.07.16-.19.69-.81.88-1.08.18-.28.37-.23.62-.14.25.09 1.61.76 1.88.9.28.14.46.21.53.32.07.12.07.67-.16 1.31Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}
export function LinkedInIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <rect x="2" y="2" width="20" height="20" rx="4" fill="#0A66C2" />
      <path
        d="M8.1 10.2v7.2H5.7v-7.2h2.4Zm.16-2.25c0 .7-.52 1.25-1.36 1.25h-.02c-.81 0-1.33-.55-1.33-1.25 0-.71.54-1.25 1.37-1.25.82 0 1.33.54 1.34 1.25ZM18.45 13.28v4.12h-2.39v-3.85c0-.97-.35-1.63-1.21-1.63-.66 0-1.05.44-1.23.87-.06.16-.08.37-.08.59v4.02h-2.39s.03-6.52 0-7.2h2.39v1.02c-.01.01-.02.02-.02.03h.02v-.03c.32-.49.88-1.19 2.15-1.19 1.57 0 2.76 1.03 2.76 3.25Z"
        fill="#FFFFFF"
      />
    </svg>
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
    <span className={`avatar ${small ? "small" : ""}`} data-tooltip={name}>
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
