import { Activity, Settings, Users } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { cx } from './ui';

export function TabBar({ unread }: { unread: number }) {
  const tabs = [
    { to: '/', label: 'Groups', icon: Users, end: true },
    { to: '/activity', label: 'Activity', icon: Activity, badge: unread },
    { to: '/settings', label: 'Settings', icon: Settings },
  ];
  return (
    <nav aria-label="Main" className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 backdrop-blur-md">
      <ul className="mx-auto flex max-w-xl">
        {tabs.map((t) => (
          <li key={t.to} className="flex-1">
            <NavLink
              to={t.to}
              end={t.end}
              className={({ isActive }) => cx('relative flex min-h-[60px] flex-col items-center justify-center gap-0.5 text-[12px]', isActive ? 'font-bold text-primary-text' : 'font-medium text-ink2')}
            >
              {({ isActive }) => (
                <>
                  <span className={cx('relative flex h-8 w-14 items-center justify-center rounded-full', isActive && 'bg-owed-bg')}>
                    <t.icon size={22} strokeWidth={isActive ? 2.5 : 2} aria-hidden />
                    {t.badge ? (
                      <span className="absolute -top-1 right-1 min-w-5 rounded-full bg-owe px-1.5 text-center text-[11px] leading-5 font-bold text-white dark:text-slate-900">
                        {t.badge > 99 ? '99+' : t.badge}
                        <span className="sr-only"> unread</span>
                      </span>
                    ) : null}
                  </span>
                  {t.label}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
