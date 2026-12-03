import { getLoginIdentifierType } from './loginIdentifier';

describe('login identifier detection', () => {
  it.each([
    ['farhandev123@yopmail.com', 'email'],
    ['person+login@example.technology', 'email'],
    ['person@example.co.in', 'email'],
    ['9876543210', 'mobile'],
    ['+919876543210', 'mobile'],
    ['teacher.name', 'username'],
    ['teacher_123', 'username'],
    ['', 'username'],
  ])('classifies %s as %s for the OTP request', (value, expected) => {
    expect(getLoginIdentifierType(value)).toBe(expected);
  });
});
