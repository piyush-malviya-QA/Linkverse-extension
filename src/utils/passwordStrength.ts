export interface PasswordValidation {
  valid: boolean;
  minLength: boolean;
  hasLower: boolean;
  hasUpper: boolean;
  hasDigit: boolean;
}

export const PASSWORD_MIN_LENGTH = 12;

export function validatePassword(password: string): PasswordValidation {
  const minLength = password.length >= PASSWORD_MIN_LENGTH;
  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasDigit = /\d/.test(password);
  return {
    valid: minLength && hasLower && hasUpper && hasDigit,
    minLength,
    hasLower,
    hasUpper,
    hasDigit,
  };
}
