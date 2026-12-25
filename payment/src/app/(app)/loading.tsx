export default function Loading() {
  return (
    <div role="status" aria-label="Wird geladen" className="grid gap-4">
      <div className="skel h-12 w-72 max-w-full !rounded-full" />
      <div className="skel h-80" />
      <div className="skel h-28" />
    </div>
  );
}
