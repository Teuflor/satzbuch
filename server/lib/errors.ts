import { ZodError } from 'zod';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Wandelt einen ZodError in eine 400-ApiError mit generischer Meldung. */
export function sendZodError(_e: ZodError): ApiError {
  return new ApiError(400, 'validation', 'Eingabe ungültig');
}