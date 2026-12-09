// What a customer or staff member may be told when something fails. Technical details (network errors, parser errors, provider or
// database messages) never reach the screen: they are logged, and the person sees "Something went wrong". Messages the app wrote
// on purpose for the person (for example "Only 3 of Chips available") still pass through. No imports: used in the browser and on the server.

export const GENERIC_ERROR = 'Something went wrong';

// Wording that only a machine or a developer would use.
const TECHNICAL = /failed to fetch|load failed|network ?error|network request|unexpected (token|end|character)|\bjson\b|is not valid|\bundefined\b|\bnull\b|cannot read|\beconn|enotfound|etimedout|timed? ?out|socket|dynamodb|\baws\b|exception|stack|internal server|\bcors\b|\bssl\b|\btls\b|certificate|websocket/i;

/** The text to show for a caught error: its own message only when it is a plain Error carrying a message written for people. */
export function safeMessage(err: unknown): string {
  if (!(err instanceof Error)) return GENERIC_ERROR;
  // TypeError ("Failed to fetch"), SyntaxError (bad JSON), DOMException and the like come from the browser or a library, not from us.
  if (err.constructor !== Error) return GENERIC_ERROR;
  const message = err.message?.trim();
  if (!message || message.length > 200 || TECHNICAL.test(message)) return GENERIC_ERROR;
  return message;
}
