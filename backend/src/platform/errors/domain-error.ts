import { PROBLEM_CODES, type ProblemCode } from "./codes";

export type ProblemParams = Record<string, unknown>;

/**
 * Base class for every error the API reports on purpose. The exception filter turns it into
 * problem+json using the catalog status; `params` is for the front-end copy (e.g. `{ until }`),
 * never for secrets or PII.
 */
export class DomainError extends Error {
  readonly code: ProblemCode;
  readonly params: ProblemParams;

  constructor(code: ProblemCode, message?: string, params: ProblemParams = {}) {
    super(message ?? PROBLEM_CODES[code].title);
    this.name = new.target.name;
    this.code = code;
    this.params = params;
  }

  get status(): number {
    return PROBLEM_CODES[this.code].status;
  }
}

export interface ValidationIssue {
  /** Dotted path, prefixed with where it came from: `body.amount`, `query.limit`. */
  path: string;
  code: string;
  message: string;
}

export class ValidationError extends DomainError {
  constructor(issues: ValidationIssue[]) {
    super("VALIDATION", undefined, { issues });
  }
}
