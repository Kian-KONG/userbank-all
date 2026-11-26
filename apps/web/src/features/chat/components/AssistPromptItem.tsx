import { cn } from '@/lib/utils';

interface Props {
  label: string;
  borderRadius: string;
  disabled?: boolean;
  onClick?: () => void;
}

const itemClassName = 'h-8 bg-[linear-gradient(to_right,#51237F_0%,#B90276_100%)] p-px';
const labelClassName =
  'flex h-full items-center justify-center bg-background px-5 text-center text-[14px] font-normal text-[#51237F] dark:text-white whitespace-nowrap';

export function AssistPromptItem({
  label,
  borderRadius,
  disabled = false,
  onClick,
}: Props) {
  const content = (
    <span style={{ borderRadius }} className={labelClassName}>
      {label}
    </span>
  );

  if (!onClick) {
    return (
      <div style={{ borderRadius }} className={itemClassName} aria-hidden="true">
        {content}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      style={{ borderRadius }}
      className={cn(
        itemClassName,
        'transition-opacity hover:opacity-90',
        disabled && 'cursor-not-allowed opacity-50',
      )}
    >
      {content}
    </button>
  );
}
