import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { cn, getInitials } from '../../lib/utils';

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
}) {
  return (
    <button
      {...props}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C59436] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer active:scale-[0.985]',
        size === 'sm'
          ? 'px-3 py-1.5 text-xs min-h-[40px] sm:min-h-[34px]'
          : 'px-4 py-2 text-sm min-h-[44px] sm:min-h-[40px]',
        variant === 'primary' &&
          'bg-slate-900 text-white hover:bg-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.16)] dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-white',
        variant === 'accent' &&
          'bg-[#B88424] text-white hover:bg-[#A3731C] shadow-[0_1px_2px_rgba(184,132,36,0.28)] dark:bg-[#C59436] dark:text-slate-950 dark:hover:bg-[#D4A447]',
        variant === 'secondary' &&
          'bg-white text-slate-700 border border-stone-200/90 hover:bg-stone-50 hover:border-stone-300 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:bg-slate-900 dark:text-slate-200 dark:border-slate-800 dark:hover:bg-slate-800/80 dark:hover:border-slate-700',
        variant === 'ghost' &&
          'text-slate-600 hover:text-slate-900 hover:bg-stone-100/80 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800/70',
        variant === 'danger' &&
          'bg-red-600 text-white hover:bg-red-700 dark:bg-red-600 dark:hover:bg-red-700',
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Input({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={cn(
        'w-full min-h-[44px] sm:min-h-[38px] rounded-lg border border-stone-200/90 bg-white px-3 py-2 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-[#C59436] focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#C59436]',
        className,
      )}
    />
  );
}

export function Textarea({
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={cn(
        'w-full rounded-lg border border-stone-200/90 bg-white px-3 py-2 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-[#C59436] focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#C59436]',
        className,
      )}
    />
  );
}

export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={cn(
        'w-full min-h-[44px] sm:min-h-[38px] rounded-lg border border-stone-200/90 bg-white px-3 py-2 text-base sm:text-sm text-slate-900 transition-colors focus:border-[#C59436] focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-[#C59436]',
        className,
      )}
    >
      {children}
    </select>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 p-0 sm:p-4 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.985 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-title"
            className={cn(
              'w-full max-h-[92dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-stone-200/90 bg-white p-5 sm:p-6 shadow-2xl dark:border-slate-800 dark:bg-[#11161F]',
              maxWidth,
            )}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-stone-300 dark:bg-slate-700 sm:hidden" />
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-stone-200/80 dark:border-slate-800">
              <div>
                <h2
                  id="modal-title"
                  className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100"
                >
                  {title}
                </h2>
                {description && (
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{description}</p>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-stone-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="pt-4">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Avatar({
  name,
  avatarUrl,
  size = 'sm',
}: {
  name: string;
  avatarUrl?: string | null;
  size?: 'xs' | 'sm' | 'md';
}) {
  const sizeClass =
    size === 'xs'
      ? 'h-5 w-5 text-[10px]'
      : size === 'md'
        ? 'h-9 w-9 text-xs'
        : 'h-7 w-7 text-[11px]';

  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        referrerPolicy="no-referrer"
        className={cn(
          'rounded-full object-cover shrink-0 border border-stone-200 dark:border-slate-700 ring-1 ring-white dark:ring-slate-900',
          sizeClass,
        )}
      />
    );
  }

  return (
    <div
      aria-label={name}
      className={cn(
        'rounded-full bg-stone-200 text-slate-700 dark:bg-slate-800 dark:text-slate-200 font-semibold flex items-center justify-center shrink-0 ring-1 ring-white dark:ring-slate-900',
        sizeClass,
      )}
    >
      {getInitials(name)}
    </div>
  );
}
