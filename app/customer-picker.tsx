"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";

type R = Record<string, any>;
const PLACEHOLDER_PHONE = "0000000000";
const phoneOf = (c: R) => (c.phone && String(c.phone) !== PLACEHOLDER_PHONE ? String(c.phone) : "");
const labelOf = (c: R) => c.display_name || c.name || `Customer #${c.id}`;

/**
 * Searchable customer dropdown. Type a name, customer code, phone, email,
 * city or GSTIN to narrow the list; arrow keys + Enter pick a customer.
 */
export default function CustomerPicker({
  customers,
  value,
  onChange,
  disabled,
  placeholder = "Search customer by name, code, phone or city",
}: {
  customers: R[];
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  const listId = useId();
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const selected = useMemo(() => customers.find((c) => String(c.id) === String(value)), [customers, value]);

  const matches = useMemo(() => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    const list = terms.length
      ? customers.filter((c) => {
          const hay = [c.customer_code, c.name, c.display_name, c.primary_contact, phoneOf(c), c.whatsapp, c.email, c.city, c.gstin]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          const digits = hay.replace(/\D/g, " ");
          return terms.every((t) => hay.includes(t) || (/^\d+$/.test(t) && digits.includes(t)));
        })
      : customers;
    return list.slice(0, 50);
  }, [customers, query]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const pick = (c: R) => {
    onChange(String(c.id));
    setOpen(false);
    setQuery("");
  };
  const show = () => {
    if (disabled) return;
    setQuery("");
    setActive(0);
    setOpen(true);
  };

  return (
    <div className={`custpicker ${open ? "open" : ""} ${disabled ? "disabled" : ""}`} ref={box}>
      <input
        ref={input}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        disabled={disabled}
        placeholder={selected ? "" : placeholder}
        value={open ? query : selected ? [labelOf(selected), phoneOf(selected), selected.customer_code].filter(Boolean).join(" · ") : ""}
        onFocus={show}
        onClick={() => !open && show()}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            if (!open) return show();
            setActive((a) => Math.min(a + 1, matches.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter") {
            if (open && matches[active]) {
              e.preventDefault();
              pick(matches[active]);
            }
          } else if (e.key === "Escape" && open) {
            e.stopPropagation();
            setOpen(false);
          } else if (e.key === "Tab") {
            setOpen(false);
          }
        }}
      />
      <span className="custpicker-icon" aria-hidden>
        {open ? "⌕" : "▾"}
      </span>
      {selected && !open && !disabled && (
        <button
          type="button"
          className="custpicker-clear"
          aria-label="Clear customer"
          onClick={() => {
            onChange("");
            input.current?.focus();
          }}
        >
          ×
        </button>
      )}
      {open && (
        <ul id={listId} role="listbox" className="custpicker-list">
          {matches.length ? (
            matches.map((c, i) => (
              <li
                key={c.id}
                role="option"
                aria-selected={String(c.id) === String(value)}
                className={`${i === active ? "active" : ""} ${String(c.id) === String(value) ? "chosen" : ""}`}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(c);
                }}
              >
                <b>{labelOf(c)}</b>
                <small>{[c.customer_code, phoneOf(c), c.city].filter(Boolean).join(" · ")}</small>
              </li>
            ))
          ) : (
            <li className="empty">No customer matches “{query}”. Use ＋ New to add one.</li>
          )}
          {customers.length > 50 && matches.length === 50 && <li className="empty">Showing first 50. Keep typing to narrow down.</li>}
        </ul>
      )}
    </div>
  );
}
