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
    <div className={cn('inline-flex items-center gap-2.5 shrink-0', className)}>
      <div className="rounded-md bg-white px-1.5 py-0.5 border border-slate-200/80 dark:border-slate-700 shrink-0">
        <img
          src="/assets/aistudio/logo_45e4b09e.png"
          alt="SM3 The Creative Entity"
          className={cn(
            'w-auto object-contain block',
            size === 'lg' ? 'h-9 sm:h-10' : 'h-6',
          )}
        />
      </div>
      {showFlowWordmark && (
        <span
          className={cn(
            'font-display font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap',
            size === 'lg' ? 'text-xl' : 'text-base',
          )}
        >
          Flow
        </span>
      )}
    </div>
  );
}
