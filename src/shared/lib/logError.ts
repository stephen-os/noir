/**
 * Small helper for invoke/promise rejections we don't otherwise handle. Instead
 * of swallowing them with `.catch(() => {})`, route them here so they land in
 * the console with context rather than vanishing.
 *
 *   invoke("do_thing").catch(logError("do_thing"))
 */
export function logError(context: string) {
  return (err: unknown) => {
    console.error(`[noir] ${context}:`, err);
  };
}
