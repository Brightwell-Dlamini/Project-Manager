import {
  CheckSquare,
  FolderKanban,
  LayoutDashboard,
  MessageSquare,
  Users,
  Wallet,
} from 'lucide-react';
import { cn } from '../../lib/utils';

type NavSection = 'overview' | 'projects' | 'project_detail' | 'my_tasks' | 'messages' | 'team' | 'finance';

export function MobileBottomNav({
  section,
  setSection,
  canAccessFinance,
  dmUnreadCount = 0,
}: {
  section: NavSection;
  setSection: (s: NavSection) => void;
  canAccessFinance: boolean;
  dmUnreadCount?: number;
}) {
  const items: Array<{
    id: Exclude<NavSection, 'project_detail'>;
    label: string;
    icon: typeof LayoutDashboard;
  }> = [
    { id: 'overview', label: 'Home', icon: LayoutDashboard },
    { id: 'projects', label: 'Projects', icon: FolderKanban },
    { id: 'my_tasks', label: 'Tasks', icon: CheckSquare },
    { id: 'messages', label: 'Messages', icon: MessageSquare },
    { id: 'team', label: 'Team', icon: Users },
    ...(canAccessFinance
      ? ([{ id: 'finance' as const, label: 'Finance', icon: Wallet }] as const)
      : []),
  ];

  return (
    <nav
      aria-label="Primary"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-stone-200/90 dark:border-slate-800 bg-white/95 dark:bg-[#0F141C]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
    >
      <div className="flex items-stretch justify-around gap-0.5 px-1 pt-1.5 pb-1.5 max-w-lg mx-auto">
        {items.map((item) => {
          const Icon = item.icon;
          const active =
            section === item.id || (item.id === 'projects' && section === 'project_detail');
          const showBadge = item.id === 'messages' && dmUnreadCount > 0;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={cn(
                'relative flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 py-1.5 px-0.5 rounded-xl min-h-[48px] cursor-pointer transition-colors',
                active
                  ? 'text-[#9E721F] dark:text-[#E0B153]'
                  : 'text-slate-500 dark:text-slate-400',
              )}
            >
              <span className="relative">
                <Icon className={cn('h-5 w-5', active && 'stroke-[2.25]')} />
                {showBadge && (
                  <span className="absolute -top-1.5 -right-2.5 h-4 min-w-[16px] px-1 rounded-full bg-red-600 text-[9px] font-semibold text-white flex items-center justify-center">
                    {dmUnreadCount > 9 ? '9+' : dmUnreadCount}
                  </span>
                )}
              </span>
              <span
                className={cn(
                  'text-[10px] leading-tight truncate max-w-full',
                  active ? 'font-semibold' : 'font-medium',
                )}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
