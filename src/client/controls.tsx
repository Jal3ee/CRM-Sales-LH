import React, {
  Children,
  Fragment,
  forwardRef,
  isValidElement,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import * as SelectPrimitive from "@radix-ui/react-select";
import * as Popover from "@radix-ui/react-popover";
import {
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react";
type Option = { value: string; label: string; disabled?: boolean };
function optionList(children: ReactNode): Option[] {
  const result: Option[] = [];
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    const p = child.props as any;
    if (child.type === Fragment) {
      result.push(...optionList(p.children));
      return;
    }
    if (child.type === "option") {
      const label = Children.toArray(p.children)
        .map((x) => (typeof x === "string" || typeof x === "number" ? x : ""))
        .join("");
      result.push({
        value: String(p.value ?? label),
        label,
        disabled: p.disabled,
      });
    }
  });
  return result;
}
const EMPTY = "__crm_empty_option__";
export const Select = forwardRef<
  HTMLButtonElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(function Select(
  {
    children,
    value,
    defaultValue,
    onChange,
    id,
    name,
    required,
    disabled,
    className = "",
    ...props
  },
  ref,
) {
  const options = optionList(children),
    [local, setLocal] = useState(String(defaultValue ?? ""));
  const current = value === undefined ? local : String(value ?? "");
  const seen = new Set<string>(),
    unique = options.filter((o) => {
      if (seen.has(o.value)) return false;
      seen.add(o.value);
      return true;
    });
  // Keep legacy selections visible until the operator chooses a configured replacement.
  if (current && !seen.has(current))
    unique.unshift({ value: current, label: `${current} · legacy` });
  return (
    <SelectPrimitive.Root
      value={current || EMPTY}
      name={name}
      disabled={disabled}
      required={required}
      onValueChange={(raw) => {
        const v = raw === EMPTY ? "" : raw;
        setLocal(v);
        onChange?.({
          target: { value: v, name, id },
          currentTarget: { value: v, name, id },
        } as React.ChangeEvent<HTMLSelectElement>);
      }}
    >
      <SelectPrimitive.Trigger
        ref={ref}
        id={id}
        className={`app-select ${className}`}
        aria-label={props["aria-label"]}
        aria-labelledby={props["aria-labelledby"]}
        aria-describedby={props["aria-describedby"]}
        aria-invalid={props["aria-invalid"]}
        title={props.title}
      >
        <SelectPrimitive.Value />
        <SelectPrimitive.Icon>
          <ChevronDown size={15} />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          className="app-select-content"
          position="popper"
          sideOffset={5}
          collisionPadding={10}
        >
          <SelectPrimitive.ScrollUpButton className="select-scroll">
            ↑
          </SelectPrimitive.ScrollUpButton>
          <SelectPrimitive.Viewport>
            {unique.map((o) => (
              <SelectPrimitive.Item
                value={o.value || EMPTY}
                disabled={o.disabled}
                key={o.value}
                className="app-select-item"
              >
                <SelectPrimitive.ItemText>{o.label}</SelectPrimitive.ItemText>
                <SelectPrimitive.ItemIndicator>
                  <Check size={14} />
                </SelectPrimitive.ItemIndicator>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
          <SelectPrimitive.ScrollDownButton className="select-scroll">
            ↓
          </SelectPrimitive.ScrollDownButton>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
});
const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function DateControl({
  value,
  onChange,
  id,
  name,
  disabled,
  required,
  min,
  max,
  type,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  const raw = String(value || ""),
    datePart = raw.slice(0, 10),
    valid = /^\d{4}-\d{2}-\d{2}$/.test(datePart),
    selected = valid ? new Date(`${datePart}T12:00:00`) : null;
  const [month, setMonth] = useState(selected || new Date()),
    [open, setOpen] = useState(false),
    [time, setTime] = useState(raw.slice(11, 16) || "09:00");
  useEffect(() => {
    if (open && valid) setMonth(new Date(`${datePart}T12:00:00`));
  }, [open, datePart, valid]);
  const isTime = type === "datetime-local",
    today = iso(new Date()),
    first = new Date(month.getFullYear(), month.getMonth(), 1),
    offset = (first.getDay() + 6) % 7,
    days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  function commit(v: string) {
    onChange?.({
      target: { value: v, name, id },
      currentTarget: { value: v, name, id },
    } as React.ChangeEvent<HTMLInputElement>);
  }
  function choose(v: string) {
    commit(v + (isTime ? `T${time}` : ""));
    if (!isTime) setOpen(false);
  }
  function keyCalendar(e: React.KeyboardEvent<HTMLButtonElement>, d: Date) {
    let delta = 0;
    if (e.key === "ArrowRight") delta = 1;
    if (e.key === "ArrowLeft") delta = -1;
    if (e.key === "ArrowDown") delta = 7;
    if (e.key === "ArrowUp") delta = -7;
    if (!delta) return;
    e.preventDefault();
    const target = new Date(d);
    target.setDate(target.getDate() + delta);
    setMonth(target);
    requestAnimationFrame(() =>
      document.getElementById(`${id || name}-day-${iso(target)}`)?.focus(),
    );
  }
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          id={id}
          disabled={disabled}
          className="app-date"
          aria-label={props["aria-label"]}
          aria-describedby={props["aria-describedby"]}
          aria-invalid={props["aria-invalid"]}
        >
          <CalendarDays size={16} />
          <span>
            {selected
              ? selected.toLocaleDateString("en-GB", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                }) + (isTime ? ` · ${raw.slice(11, 16)}` : "")
              : "Select date"}
          </span>
          <ChevronDown size={14} />
        </button>
      </Popover.Trigger>
      <input type="hidden" name={name} value={raw} />
      <Popover.Portal>
        <Popover.Content
          className="app-calendar"
          sideOffset={7}
          collisionPadding={12}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            requestAnimationFrame(() =>
              document
                .getElementById(`${id || name}-day-${valid ? datePart : today}`)
                ?.focus(),
            );
          }}
        >
          <div className="calendar-month">
            <button
              type="button"
              className="icon-button"
              aria-label="Previous month"
              onClick={() =>
                setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))
              }
            >
              <ChevronLeft size={17} />
            </button>
            <Select
              aria-label="Calendar month"
              value={String(month.getMonth())}
              onChange={(e) =>
                setMonth(
                  new Date(month.getFullYear(), Number(e.target.value), 1),
                )
              }
            >
              {Array.from({ length: 12 }, (_, i) => (
                <option value={i} key={i}>
                  {new Date(2026, i, 1).toLocaleDateString("en-US", {
                    month: "long",
                  })}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Calendar year"
              value={String(month.getFullYear())}
              onChange={(e) =>
                setMonth(new Date(Number(e.target.value), month.getMonth(), 1))
              }
            >
              {Array.from(
                { length: 81 },
                (_, i) => new Date().getFullYear() - 40 + i,
              ).map((y) => (
                <option key={y}>{y}</option>
              ))}
            </Select>
            <button
              type="button"
              className="icon-button"
              aria-label="Next month"
              onClick={() =>
                setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))
              }
            >
              <ChevronRight size={17} />
            </button>
          </div>
          <div className="calendar-grid" role="grid" aria-label="Select date">
            <div role="row" className="calendar-week">
              {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => (
                <span role="columnheader" key={d}>
                  {d}
                </span>
              ))}
            </div>
            <div role="row" className="calendar-days">
              {Array.from({ length: offset }, (_, i) => (
                <span key={`blank-${i}`} />
              ))}
              {Array.from({ length: days }, (_, i) => {
                const d = new Date(
                    month.getFullYear(),
                    month.getMonth(),
                    i + 1,
                  ),
                  s = iso(d);
                return (
                  <button
                    role="gridcell"
                    id={`${id || name}-day-${s}`}
                    key={s}
                    type="button"
                    aria-label={d.toLocaleDateString("en-US", {
                      dateStyle: "full",
                    })}
                    aria-selected={s === datePart}
                    className={`${s === datePart ? "selected" : ""} ${s === today ? "today" : ""}`}
                    disabled={
                      (!!min && s < String(min).slice(0, 10)) ||
                      (!!max && s > String(max).slice(0, 10))
                    }
                    onClick={() => choose(s)}
                    onKeyDown={(e) => keyCalendar(e, d)}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>
          </div>
          {isTime && (
            <div className="calendar-time">
              <label>
                Hour
                <Select
                  aria-label="Hour"
                  value={time.slice(0, 2)}
                  onChange={(e) => {
                    const v = e.target.value + time.slice(2);
                    setTime(v);
                    if (valid) commit(`${datePart}T${v}`);
                  }}
                >
                  {Array.from({ length: 24 }, (_, i) =>
                    String(i).padStart(2, "0"),
                  ).map((h) => (
                    <option key={h}>{h}</option>
                  ))}
                </Select>
              </label>
              <label>
                Min
                <Select
                  aria-label="Minute"
                  value={time.slice(3)}
                  onChange={(e) => {
                    const v = time.slice(0, 3) + e.target.value;
                    setTime(v);
                    if (valid) commit(`${datePart}T${v}`);
                  }}
                >
                  {Array.from({ length: 60 }, (_, i) =>
                    String(i).padStart(2, "0"),
                  ).map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </Select>
              </label>
              <button
                type="button"
                className="button secondary"
                onClick={() => setOpen(false)}
              >
                Done
              </button>
            </div>
          )}
          <div className="calendar-footer">
            <button
              type="button"
              className="text-button"
              onClick={() => {
                setMonth(new Date());
                choose(today);
              }}
            >
              Today
            </button>
            {!required && (
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  commit("");
                  setOpen(false);
                }}
              >
                Clear
              </button>
            )}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
export const Input = forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(function Input(props, ref) {
  if (props.type === "date" || props.type === "datetime-local")
    return <DateControl {...props} />;
  if (props.inputMode === "decimal") return <MoneyInput {...props} ref={ref} />;
  return <input {...props} ref={ref} />;
});
function canonicalToRupiah(raw: string): string {
  const s = String(raw ?? "").trim();
  if (!s) return "";
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return s;
  const [whole, decimal] = s.split(".");
  const formatted = new Intl.NumberFormat("id-ID").format(BigInt(whole));
  const cleanDec = decimal && Number(decimal) !== 0 ? "," + decimal : "";
  return `Rp ${formatted}${cleanDec}`;
}
function typedToRupiah(raw: string): { display: string; normalized: string } {
  let s = raw.replace(/^Rp\s*/i, "").trim();
  if (!s) return { display: "", normalized: "" };
  // Remove thousand separator dots (dots followed by 3 digits)
  s = s.replace(/\.(?=\d{3}(?:\D|$))/g, "");
  // If pasted canonical decimal like 75000000.50, convert single dot to comma
  if (!s.includes(",") && /^\d+\.\d{1,2}$/.test(s)) {
    const [w, d] = s.split(".");
    s = Number(d) === 0 ? w : `${w},${d}`;
  }
  const cleaned = s.replace(/[^\d,]/g, "");
  if (!cleaned) return { display: "", normalized: "" };
  const commaIdx = cleaned.indexOf(",");
  const intPart = (commaIdx >= 0 ? cleaned.slice(0, commaIdx) : cleaned).replace(
    /^0+(?=\d)/,
    "",
  );
  const decPart =
    commaIdx >= 0
      ? cleaned
          .slice(commaIdx + 1)
          .replace(/,/g, "")
          .slice(0, 2)
      : null;
  if (!intPart && decPart === null) return { display: "", normalized: "" };
  const safeInt = intPart || "0";
  const formattedInt = new Intl.NumberFormat("id-ID").format(BigInt(safeInt));
  const display = `Rp ${formattedInt}${decPart !== null ? "," + decPart : ""}`;
  const normalized =
    decPart !== null && decPart.length > 0 ? `${safeInt}.${decPart}` : safeInt;
  return { display, normalized };
}
const MoneyInput = forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(function MoneyInput(
  { value, onChange, onFocus, onBlur, placeholder, ...props },
  ref,
) {
  const [editing, setEditing] = useState(false),
    [display, setDisplay] = useState(canonicalToRupiah(String(value ?? "")));
  useEffect(() => {
    if (!editing) setDisplay(canonicalToRupiah(String(value ?? "")));
  }, [value, editing]);
  return (
    <input
      {...props}
      ref={ref}
      type="text"
      value={display}
      placeholder={placeholder || "Rp 0"}
      inputMode="decimal"
      onFocus={(e) => {
        setEditing(true);
        setDisplay(canonicalToRupiah(String(value ?? "")));
        onFocus?.(e);
      }}
      onBlur={(e) => {
        setEditing(false);
        setDisplay(canonicalToRupiah(String(value ?? "")));
        onBlur?.(e);
      }}
      onChange={(e) => {
        const { display: nextDisplay, normalized } = typedToRupiah(
          e.target.value,
        );
        setDisplay(nextDisplay);
        onChange?.({
          ...e,
          target: { ...e.target, value: normalized },
          currentTarget: { ...e.currentTarget, value: normalized },
        } as React.ChangeEvent<HTMLInputElement>);
      }}
    />
  );
});
