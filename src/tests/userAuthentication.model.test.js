import { describe, expect, it } from 'vitest';
import UserAuthentication from "../modules/models/userAuthentication/userAuthentication.model.js";

describe('UserAuthentication model', () => {
  it('normalizes email addresses', () => {
    const authentication = new UserAuthentication({
      userId: '507f1f77bcf86cd799439011',
      email: '  USER@EXAMPLE.COM  ',
    });
    expect(authentication.email).toBe('user@example.com');
  });

  it('accepts E.164 phone numbers', async () => {
    const authentication = new UserAuthentication({
      userId: '507f1f77bcf86cd799439011',
      phone: '+96170123456',
    });
    await expect(authentication.validate()).resolves.toBeUndefined();
  });

  it('rejects a record without a sign-in identity', async () => {
    const authentication = new UserAuthentication({
      userId: '507f1f77bcf86cd799439011',
    });
    await expect(authentication.validate()).rejects.toThrow(/sign-in identity/i);
  });

  it('does not serialize the password hash', () => {
    const authentication = new UserAuthentication({
      userId: '507f1f77bcf86cd799439011',
      email: 'user@example.com',
      passwordHash: 'not-a-real-hash',
    });
    expect(authentication.toJSON()).not.toHaveProperty('passwordHash');
    expect(authentication.toObject()).not.toHaveProperty('passwordHash');
  });
});
