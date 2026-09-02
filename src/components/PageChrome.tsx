import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Home / AppTopBar content inset. */
export const PAGE_INSET_CLASS = 'pl-8 pr-6';

/** Chat main-panel inset (header, messages, composer). */
export const CHAT_INSET_CLASS = 'px-4 lg:px-8';

export function PageScrollArea({
  children,
  className,
  as: Comp = 'main',
}: {
  children: ReactNode;
  className?: string;
  as?: 'main' | 'div';
}) {
  return (
    <Comp className={cn('overflow-y-auto scrollbar-none', PAGE_INSET_CLASS, className)}>
      {children}
    </Comp>
  );
}

export function CenteredPage({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto h-full max-w-[640px] overflow-y-auto px-4 py-6 scrollbar-none">
      {children}
    </main>
  );
}

export function PageTitle({
  children,
  className,
  variant = 'page',
  ...props
}: HTMLAttributes<HTMLHeadingElement> & {
  variant?: 'page' | 'chat';
}) {
  return (
    <h1
      className={cn(
        'font-bold text-foreground',
        variant === 'page' && 'text-[20px]',
        variant === 'chat' && 'text-base lg:text-lg',
        className,
      )}
      {...props}
    >
      {children}
    </h1>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('mb-6 flex items-start justify-between gap-4', className)}>
      <div className="min-w-0">
        <PageTitle>{title}</PageTitle>
        {subtitle ? (
          <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex shrink-0 items-center gap-2">{actions}</div>
      ) : null}
    </div>
  );
}

export function PageSection({
  title,
  actions,
  children,
  className,
  compact = false,
}: {
  title?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  className?: string;
  compact?: boolean;
}) {
  return (
    <section className={cn('w-full', className)}>
      {(title != null && title !== '') || actions ? (
        <div
          className={cn(
            'flex items-center justify-between gap-3',
            compact ? 'mb-2' : 'mb-6',
          )}
        >
          {title != null && title !== '' ? (
            <h2 className="text-left text-[16px] font-bold">{title}</h2>
          ) : (
            <span />
          )}
          {actions}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function SurfaceList({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'overflow-hidden rounded-[10px] bg-background divide-y divide-border',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function SurfaceListRow({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex w-full items-center gap-3 px-4 py-3', className)}>
      {children}
    </div>
  );
}

export function SurfacePanel({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('rounded-[10px] bg-background', className)}>
      {children}
    </div>
  );
}
