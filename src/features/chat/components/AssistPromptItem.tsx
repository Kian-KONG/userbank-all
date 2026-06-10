import { cn } from '@/lib/utils';

interface Props {
  label: string;
  borderRadius: string;
  disabled?: boolean;
  onClick: () => void;
}

export function AssistPromptItem({ label, borderRadius, disabled = false, onClick }: Props) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      style={{ borderRadius }}
      className={cn(
        'h-8 bg-[linear-gradient(to_right,#51237F_0%,#B90276_100%)] p-px transition-opacity hover:opacity-90',
        disabled && 'cursor-not-allowed opacity-50',
      )}
    >
      <span
        style={{ borderRadius }}
        className="flex h-full items-center justify-center bg-white px-5 text-center text-[14px] font-normal text-[#51237F] whitespace-nowrap"
      >
        {label}
      </span>
    </button>
  );
}
