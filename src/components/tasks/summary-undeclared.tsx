/** The enabled tasks that post to the same channel as a task with a declared summary and say nothing about their own (v7 · step 4-C): a publisher that does not declare itself is still seen. */
export function SummaryUndeclaredLine({ tasks }: { tasks: { key: string; name: string }[] }) {
  if (!tasks.length) return null;
  const names = tasks.slice(0, 4).map((t) => `«${t.name}»`).join(" و");
  return <p className="px-4 text-base text-fg-muted">بتنشر لنفس القناة اللي فيها ملخص مكتوب وما حكت عن ملخصها: {names}{tasks.length > 4 ? " وغيرها" : ""}.</p>;
}
