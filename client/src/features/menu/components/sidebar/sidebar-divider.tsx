import { cn } from '@/shared/utils/cn';

export const SidebarDivider = ({ className }: { className?: string }) => (
  <div aria-hidden="true" className={cn('px-2 py-1', className)}>
    <div className="h-px w-full rounded-full bg-sidebar-border/80" />
  </div>
);
