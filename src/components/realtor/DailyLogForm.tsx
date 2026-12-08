"use client";

import React, { useRef, useState } from "react";
import { Plus, Trash2, MapPin, UserPlus, Home } from "lucide-react";
import {
  GlassButton,
  GlassCard,
  GlassInput,
  SegmentedControl,
  useToast,
} from "@/components/ui";
import type { RealtorDailyLogDto } from "@/modules/logs";

interface ContactDraft {
  name: string;
  phone: string;
}

interface DailyLogFormProps {
  mode: "create" | "edit";
  logId?: string;
  initialLog?: RealtorDailyLogDto;
  onSuccess: (saved: RealtorDailyLogDto) => void;
  onCancel?: () => void;
}

function makeUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export function DailyLogForm({
  mode,
  logId,
  initialLog,
  onSuccess,
  onCancel,
}: DailyLogFormProps) {
  const { showToast } = useToast();

  // Stable Idempotency-Key for create attempts so double-taps & retries never create duplicates
  const idempotencyKeyRef = useRef<string>(makeUuid());

  const [locations, setLocations] = useState<string[]>(
    initialLog && initialLog.locations.length > 0
      ? initialLog.locations.map((l) => l.name)
      : [""]
  );
  const [inspection, setInspection] = useState<"no" | "yes">(
    initialLog?.inspection ? "yes" : "no"
  );
  const [inspectionProperty, setInspectionProperty] = useState<string>(
    initialLog?.inspectionProperty ?? ""
  );
  const [contacts, setContacts] = useState<ContactDraft[]>(
    initialLog?.contacts.map((c) => ({ name: c.name, phone: c.phone })) ?? []
  );
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function updateLocation(index: number, value: string) {
    setLocations((prev) => prev.map((item, i) => (i === index ? value : item)));
  }

  function addLocation() {
    setLocations((prev) => [...prev, ""]);
  }

  function removeLocation(index: number) {
    setLocations((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== index) : prev));
  }

  function addContact() {
    setContacts((prev) => [...prev, { name: "", phone: "" }]);
  }

  function updateContact(index: number, field: keyof ContactDraft, value: string) {
    setContacts((prev) =>
      prev.map((c, i) => (i === index ? { ...c, [field]: value } : c))
    );
  }

  function removeContact(index: number) {
    setContacts((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    const cleanedLocations = locations.map((l) => l.trim()).filter(Boolean);
    if (cleanedLocations.length === 0) {
      setError("Please add at least one marketing location.");
      return;
    }

    const isInspection = inspection === "yes";
    if (isInspection && !inspectionProperty.trim()) {
      setError("Please enter the property inspected.");
      return;
    }

    const cleanedContacts = contacts
      .map((c) => ({ name: c.name.trim(), phone: c.phone.trim() }))
      .filter((c) => c.name.length > 0 || c.phone.length > 0);

    for (const c of cleanedContacts) {
      if (c.name.length < 2 || c.phone.length < 7) {
        setError("Each added contact must include both a valid name and phone number.");
        return;
      }
    }

    setSubmitting(true);
    try {
      const payload = {
        locations: cleanedLocations,
        inspection: isInspection,
        inspectionProperty: isInspection ? inspectionProperty.trim() : null,
        contacts: cleanedContacts,
        ...(mode === "edit" && reason.trim() ? { reason: reason.trim() } : {}),
      };

      const url = mode === "create" ? "/api/v1/logs" : `/api/v1/logs/${logId}`;
      const method = mode === "create" ? "POST" : "PATCH";
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (mode === "create") {
        headers["Idempotency-Key"] = idempotencyKeyRef.current;
      }

      const res = await fetch(url, {
        method,
        headers,
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.code === "IDEMPOTENCY_KEY_CONFLICT") {
          idempotencyKeyRef.current = makeUuid();
        }
        setError(data.message ?? "Could not save daily log. Please review your inputs.");
        return;
      }

      showToast(
        mode === "create"
          ? "Daily log submitted!"
          : "Daily log updated successfully.",
        "success"
      );
      onSuccess(data.log);
    } catch {
      setError("Network error — tap submit again safely (duplicate protection active).");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <GlassCard strong padding="lg">
      <form onSubmit={handleSubmit} className="space-y-6" noValidate>
        {error && (
          <div
            role="alert"
            className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs font-medium text-red-700 dark:text-red-300"
          >
            {error}
          </div>
        )}

        {/* Marketing Locations (Required, 1+) */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MapPin
                className="h-4 w-4"
                style={{ color: "var(--accent-emerald)" }}
              />
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Marketing Locations
              </h2>
            </div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Required (1+)
            </span>
          </div>

          <div className="space-y-2.5">
            {locations.map((loc, idx) => (
              <div key={idx} className="flex items-end gap-2">
                <GlassInput
                  label={idx === 0 ? "Location 1" : `Location ${idx + 1}`}
                  placeholder="e.g. Lekki Phase 1, Ikoyi, Sangotedo"
                  value={loc}
                  required={idx === 0}
                  onChange={(e) => updateLocation(idx, e.target.value)}
                />
                {locations.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeLocation(idx)}
                    aria-label={`Remove location ${idx + 1}`}
                    className="mb-0.5 flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-2xl border border-red-500/20 bg-red-500/10 text-red-600 transition-colors hover:bg-red-500/20 dark:text-red-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <GlassButton
            type="button"
            variant="secondary"
            size="sm"
            onClick={addLocation}
          >
            <Plus className="h-4 w-4" />
            Add another location
          </GlassButton>
        </section>

        {/* Inspection (Yes / No + Property Inspected) */}
        <section className="space-y-3 border-t border-[var(--glass-border-subtle)] pt-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Home
                className="h-4 w-4"
                style={{ color: "var(--accent-gold)" }}
              />
              <div>
                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                  Property Inspection
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Did you conduct a property inspection today?
                </p>
              </div>
            </div>

            <SegmentedControl<"no" | "yes">
              ariaLabel="Inspection conducted"
              value={inspection}
              onChange={(val) => {
                setInspection(val);
                if (val === "no") setInspectionProperty("");
              }}
              options={[
                { value: "no", label: "No" },
                { value: "yes", label: "Yes" },
              ]}
            />
          </div>

          {inspection === "yes" && (
            <div className="pt-1">
              <GlassInput
                label="Property Inspected"
                placeholder="e.g. 4-Bedroom Terrace, Chevy View Estate"
                value={inspectionProperty}
                required
                onChange={(e) => setInspectionProperty(e.target.value)}
              />
            </div>
          )}
        </section>

        {/* Contacts (Optional, 0 or more) */}
        <section className="space-y-3 border-t border-[var(--glass-border-subtle)] pt-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <UserPlus
                className="h-4 w-4"
                style={{ color: "var(--accent-sky)" }}
              />
              <div>
                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                  Contacts Met
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Optional — only add if you met prospective clients today.
                </p>
              </div>
            </div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Optional
            </span>
          </div>

          {contacts.length > 0 && (
            <div className="space-y-3">
              {contacts.map((contact, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl border border-[var(--glass-border)] p-3.5"
                  style={{ background: "var(--segment-track-bg)" }}
                >
                  <div className="mb-2.5 flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                      Contact {idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeContact(idx)}
                      aria-label={`Remove contact ${idx + 1}`}
                      className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-500/10 dark:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <GlassInput
                      label="Contact Name"
                      placeholder="e.g. Mrs. Adeyemi"
                      value={contact.name}
                      onChange={(e) => updateContact(idx, "name", e.target.value)}
                    />
                    <GlassInput
                      label="Phone Number"
                      type="tel"
                      placeholder="+234 800 000 0000"
                      value={contact.phone}
                      onChange={(e) => updateContact(idx, "phone", e.target.value)}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          <GlassButton
            type="button"
            variant="secondary"
            size="sm"
            onClick={addContact}
          >
            <Plus className="h-4 w-4" />
            {contacts.length === 0 ? "Add contact (optional)" : "Add another contact"}
          </GlassButton>
        </section>

        {mode === "edit" && (
          <section className="border-t border-[var(--glass-border-subtle)] pt-5">
            <GlassInput
              label="Edit Note (Optional)"
              placeholder="Briefly note what you corrected"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </section>
        )}

        <div className="flex flex-col gap-2.5 pt-2 sm:flex-row">
          <GlassButton
            type="submit"
            fullWidth
            size="lg"
            loading={submitting}
          >
            {mode === "create" ? "Submit Today's Log" : "Save Changes"}
          </GlassButton>
          {onCancel && (
            <GlassButton
              type="button"
              variant="secondary"
              size="lg"
              onClick={onCancel}
              disabled={submitting}
              className="sm:w-40"
            >
              Cancel
            </GlassButton>
          )}
        </div>
      </form>
    </GlassCard>
  );
}
