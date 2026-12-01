import { cn } from '../../lib/utils';

export function SM3Logo({
  size = 'sm',
  showFlowWordmark = true,
  className,
}: {
  size?: 'sm' | 'lg';
  showFlowWordmark?: boolean;
  className?: string;
}) {
  return (
    <div className={cn('inline-flex items-center gap-2.5 shrink-0 select-none', className)}>
      <div className="rounded-lg bg-white px-2 py-1 border border-stone-200/90 dark:border-slate-700/80 shadow-[0_1px_2px_rgba(15,23,42,0.05)] shrink-0">
        <img
          src="/assets/aistudio/logo_45e4b09e.png"
          alt="SM3 The Creative Entity"
          className={cn(
            'w-auto object-contain block',
            size === 'lg' ? 'h-9 sm:h-10' : 'h-[22px]',
          )}
        />
      </div>
      {showFlowWordmark && (
        <div className="flex items-baseline gap-1.5 whitespace-nowrap">
          <span
            className={cn(
              'font-display font-bold tracking-tight text-slate-900 dark:text-slate-100',
              size === 'lg' ? 'text-xl' : 'text-[15px]',
            )}
          >
            Flow
          </span>
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 rounded-full bg-[#C59436] shrink-0"
          />
        </div>
      )}
    </div>
  );
}
