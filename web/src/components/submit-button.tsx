'use client';
import { useEffect, useState, type ButtonHTMLAttributes } from 'react';
import { useFormStatus } from 'react-dom';

/** A submit button for a server-action form: while the action runs it shows a spinner on the button that was
 *  pressed and locks every button of the same form, so a second click cannot repeat the action. */
export function SubmitButton({ children, className, disabled, onClick, ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  const { pending } = useFormStatus();
  const [mine, setMine] = useState(false);
  useEffect(() => { if (!pending) setMine(false); }, [pending]);
  return (
    <button {...rest} className={className} disabled={disabled || pending} aria-busy={pending && mine} onClick={(e) => { setMine(true); onClick?.(e); }}>
      {pending && mine && <span className="spinner btn-spin" role="status" aria-label="Working" />}
      {children}
    </button>
  );
}
