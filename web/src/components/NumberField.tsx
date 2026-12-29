import React, { useEffect, useId, useRef, useState } from 'react';
import { UiLocale } from '../core/models';

export interface NumberFieldProps {
  label: string;
  value: number;
  locale: UiLocale;
  onCommit: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  integer?: boolean;
  disabled?: boolean;
  validate?: (value: number) => string | null;
}

function normalize(draft: string): string {
  return draft.trim().replace(',', '.');
}

export const NumberField: React.FC<NumberFieldProps> = ({
  label,
  value,
  locale,
  onCommit,
  min,
  max,
  step,
  integer = false,
  disabled = false,
  validate,
}) => {
  const isRu = locale === 'ru';
  const id = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [draft, setDraft] = useState<string>(String(value));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (document.activeElement !== inputRef.current) {
      setDraft(String(value));
      setError(null);
    }
  }, [value]);

  const evaluate = (
    raw: string,
  ): { next: number; message: string | null } => {
    const normalized = normalize(raw);
    if (normalized === '') {
      return { next: value, message: isRu ? 'Введите число' : 'Enter a number' };
    }
    const parsed = Number(normalized);
    if (!Number.isFinite(parsed)) {
      return { next: value, message: isRu ? 'Нужно число' : 'Must be a number' };
    }
    let next = integer ? Math.round(parsed) : parsed;
    if (min !== undefined && next < min) next = min;
    if (max !== undefined && next > max) next = max;
    const validation = validate ? validate(next) : null;
    return { next, message: validation };
  };

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>): void => {
    const raw = event.target.value;
    setDraft(raw);
    const normalized = normalize(raw);
    const parsed = Number(normalized);
    if (normalized === '' || !Number.isFinite(parsed)) {
      setError(null);
      return;
    }
    let next = integer ? Math.round(parsed) : parsed;
    const inRange =
      (min === undefined || next >= min) && (max === undefined || next <= max);
    if (!inRange) {
      setError(null);
      return;
    }
    const validation = validate ? validate(next) : null;
    if (validation) {
      setError(null);
      return;
    }
    setError(null);
    onCommit(next);
  };

  const commitDraft = (): void => {
    const { next, message } = evaluate(draft);
    if (message) {
      setError(message);
      return;
    }
    setError(null);
    const formatted = String(next);
    setDraft(formatted);
    if (next !== value) onCommit(next);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commitDraft();
    } else if (event.key === 'Escape') {
      setDraft(String(value));
      setError(null);
      inputRef.current?.blur();
    }
  };

  const errorId = `${id}-error`;
  const hasError = error !== null;

  return (
    <label className="field" htmlFor={id}>
      <span>{label}</span>
      <input
        ref={inputRef}
        id={id}
        type="number"
        value={draft}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        aria-invalid={hasError}
        aria-describedby={hasError ? errorId : undefined}
        onChange={handleChange}
        onBlur={commitDraft}
        onKeyDown={handleKeyDown}
      />
      {hasError && (
        <span className="field-error" id={errorId} role="alert">
          {error}
        </span>
      )}
    </label>
  );
};
