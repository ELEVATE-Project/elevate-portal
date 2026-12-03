// Labels and hints are translated display content. Determine the OTP payload
// from the entered value, including when one field accepts email and phone.
export const getLoginIdentifierType = (
  value: string
): 'email' | 'mobile' | 'username' => {
  if (/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(value)) {
    return 'email';
  }
  if (/^\+?[0-9]+$/.test(value)) {
    return 'mobile';
  }
  return 'username';
};
