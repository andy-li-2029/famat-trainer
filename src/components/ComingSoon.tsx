// Placeholder for pages whose feature isn't built yet.
// Delete it from a page when that page's roadmap task is done.
export function ComingSoon({ task }: { task: string }) {
  return (
    <p className="rounded-lg border border-dashed border-line bg-surface p-4 text-muted">
      Coming soon (roadmap task {task}).
    </p>
  );
}
