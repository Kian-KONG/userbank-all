export function BlockBar() {
  return (
    <span className="inline-flex items-end gap-0.5 ml-1 h-3 align-middle">
      {[0, 1, 2].map(i => (
        <span
          key={i}
          className="h-2 w-1 rounded-sm bg-foreground/30 origin-bottom animate-pulse"
          style={{ animationDelay: `${i * 200}ms` }}
        />
      ))}
    </span>
  );
}
