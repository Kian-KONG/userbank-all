import { BrandLoader } from '@/components/BrandLoader';
import { cn } from '@/lib/utils';

export function LoadingSpinner({ className }: { className?: string }) {
  return <BrandLoader size="sm" className={cn('h-5 w-5 text-muted-foreground', className)} />;
}
