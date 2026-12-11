/**
 * A domain error is `new Error(CODE)` mapped to an Arabic message by each
 * controller's ERR_MAP. A bare message says WHAT failed; a service can also
 * attach WHY (one line per affected item) and WHAT TO DO, so the person at the
 * screen can fix it without asking a developer to read the database.
 */
export type ErrorExplanation = {
  /** One Arabic line per affected item, e.g. «RMX-R-000123: مباع على الفاتورة …». */
  details?: string[];
  /** What the user can do about it. */
  hint?: string;
  /** Affected barcodes — appended to the message when no details are given. */
  barcodes?: string[];
};

export function explainedError(code: string, explanation: ErrorExplanation): Error & ErrorExplanation {
  return Object.assign(new Error(code), explanation);
}

export type ErrorBody = {
  error: string;
  message: string;
  details?: string[];
  hint?: string;
  barcodes?: string[];
};

/** Response body for a mapped domain error, carrying any explanation the service attached. */
export function errorBody(e: Error, message: string, hint?: string): ErrorBody {
  const { details, hint: serviceHint, barcodes } = e as Error & ErrorExplanation;
  const body: ErrorBody = { error: e.message, message };
  if (details && details.length > 0) body.details = details;
  else if (barcodes && barcodes.length > 0) body.message = `${message}: ${barcodes.join('، ')}`;
  if (barcodes && barcodes.length > 0) body.barcodes = barcodes;
  const finalHint = serviceHint ?? hint;
  if (finalHint) body.hint = finalHint;
  return body;
}
