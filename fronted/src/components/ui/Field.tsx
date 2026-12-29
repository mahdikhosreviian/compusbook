import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { cx } from "../../lib/cx";

type FieldShellProps = {
  id: string;
  label?: ReactNode;
  hint?: ReactNode;
  error?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
};

function FieldShell({
  id,
  label,
  hint,
  error,
  required,
  children,
  className,
}: FieldShellProps) {
  return (
    <div className={cx("field", error && "field--error", className)}>
      {label ? (
        <label className="field__label" htmlFor={id}>
          {label}
          {required ? <span className="field__required" aria-hidden="true">*</span> : null}
        </label>
      ) : null}
      {children}
      {error ? (
        <p className="field__message field__message--error" id={`${id}-error`}>
          {error}
        </p>
      ) : hint ? (
        <p className="field__message" id={`${id}-hint`}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

type TextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "size"> & {
  label?: ReactNode;
  hint?: ReactNode;
  error?: string;
  inputDir?: "ltr" | "rtl";
  trailing?: ReactNode;
};

export function TextField({
  label,
  hint,
  error,
  inputDir,
  trailing,
  className,
  id: providedId,
  required,
  ...rest
}: TextFieldProps) {
  const generated = useId();
  const id = providedId ?? generated;
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <FieldShell
      id={id}
      label={label}
      hint={hint}
      error={error}
      required={required}
      className={className}
    >
      <div className={cx("field__control", trailing ? "field__control--trailing" : undefined)}>
        <input
          {...rest}
          id={id}
          required={required}
          className="field__input"
          dir={inputDir}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
        />
        {trailing ? <span className="field__trailing">{trailing}</span> : null}
      </div>
    </FieldShell>
  );
}

type TextAreaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label?: ReactNode;
  hint?: ReactNode;
  error?: string;
};

export function TextArea({
  label,
  hint,
  error,
  className,
  id: providedId,
  required,
  ...rest
}: TextAreaProps) {
  const generated = useId();
  const id = providedId ?? generated;
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <FieldShell
      id={id}
      label={label}
      hint={hint}
      error={error}
      required={required}
      className={className}
    >
      <textarea
        {...rest}
        id={id}
        required={required}
        className="field__input field__textarea"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
      />
    </FieldShell>
  );
}

type SelectFieldProps = SelectHTMLAttributes<HTMLSelectElement> & {
  label?: ReactNode;
  hint?: ReactNode;
  error?: string;
  children: ReactNode;
};

export function SelectField({
  label,
  hint,
  error,
  className,
  id: providedId,
  required,
  children,
  ...rest
}: SelectFieldProps) {
  const generated = useId();
  const id = providedId ?? generated;
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <FieldShell
      id={id}
      label={label}
      hint={hint}
      error={error}
      required={required}
      className={className}
    >
      <select
        {...rest}
        id={id}
        required={required}
        className="field__input field__select"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
      >
        {children}
      </select>
    </FieldShell>
  );
}

type CheckboxProps = InputHTMLAttributes<HTMLInputElement> & {
  label: ReactNode;
  hint?: ReactNode;
};

export function CheckboxField({ label, hint, className, ...rest }: CheckboxProps) {
  const generated = useId();
  const id = rest.id ?? generated;
  return (
    <label className={cx("checkbox", className)} htmlFor={id}>
      <input {...rest} id={id} type="checkbox" className="checkbox__input" />
      <span className="checkbox__box" aria-hidden="true">
        <svg viewBox="0 0 12 12">
          <path d="m2.2 6.1 2.5 2.5 5-5.2" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <span className="checkbox__label">
        {label}
        {hint ? <span className="checkbox__hint">{hint}</span> : null}
      </span>
    </label>
  );
}
