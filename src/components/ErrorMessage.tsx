interface Props {
  message: string;
}

export function ErrorMessage({ message }: Props) {
  return (
    <div
      role="alert"
      aria-live="polite"
      className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive whitespace-pre-wrap break-words"
    >
      {message}
    </div>
  );
}
