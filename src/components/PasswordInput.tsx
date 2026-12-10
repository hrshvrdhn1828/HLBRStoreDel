'use client';

import { useState, type InputHTMLAttributes } from 'react';

/** A password field with a Show / Hide toggle, so what is being typed can be checked. */
export default function PasswordInput({ className = '', ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input {...props} type={visible ? 'text' : 'password'} className={`${className} w-full pr-16`} />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
        className="absolute inset-y-0 right-0 px-3 text-xs font-medium text-stone-500 hover:text-stone-800"
      >
        {visible ? 'Hide' : 'Show'}
      </button>
    </div>
  );
}
