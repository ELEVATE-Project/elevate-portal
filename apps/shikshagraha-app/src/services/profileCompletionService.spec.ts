import { schemaRead } from './LoginService';
import { resetAuthRedirectFlag, UnauthorizedError } from '../utils/Helper';
import {
  extractMandatoryFields,
  getValue,
  hasFlow,
  hasValue,
  isMandatoryProfileComplete,
} from './profileCompletionService';

jest.mock('./LoginService', () => ({ schemaRead: jest.fn() }));
jest.mock('@shared-lib', () => ({ getEnvValue: () => '^[A-Za-z0-9_]+$' }));

const formResponse = (fields: unknown) => ({
  result: { data: { fields: { result: fields } } },
});
const profileResponse = (profile: unknown, status = 200) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    text: async () =>
      profile === undefined
        ? ''
        : JSON.stringify({ result: { response: profile } }),
  } as Response);

describe('profile completion', () => {
  const originalFetch = global.fetch;
  const fetchProfile = jest.fn();
  beforeEach(() => {
    resetAuthRedirectFlag();
    localStorage.clear();
    localStorage.setItem('accToken', 'token');
    localStorage.setItem('flow', 'teacher');
    global.fetch = fetchProfile;
    fetchProfile.mockReset();
    jest.mocked(schemaRead).mockReset();
    jest
      .mocked(schemaRead)
      .mockResolvedValue(formResponse([{ name: 'age', isRequired: true }]));
    fetchProfile.mockResolvedValue(profileResponse({ age: 25 }));
  });
  afterAll(() => {
    global.fetch = originalFetch;
  });

  it.each([null, undefined, '', '  ', '\n\t', [], {}])(
    'hasValue rejects empty value %j',
    (value) => {
      expect(hasValue(value)).toBe(false);
    }
  );
  it.each([0, false, '0', ' 25 ', ['teacher'], { _id: 'entity' }])(
    'hasValue accepts %j',
    (value) => {
      expect(hasValue(value)).toBe(true);
    }
  );

  it('reads flow only from the saved URL parameter', () => {
    expect(hasFlow()).toBe(true);
    localStorage.removeItem('flow');
    expect(hasFlow()).toBe(false);
    localStorage.setItem('flow', ' ');
    expect(hasFlow()).toBe(false);
  });

  it('extracts only fields directly marked isRequired:true', () => {
    const age = { name: 'age', isRequired: true };
    const district = { name: 'district', isRequired: true };
    const fields = [
      age,
      district,
      { name: 'optional', isRequired: false },
      { name: 'legacy', required: true },
      { name: 'validationOnly', validation: { isRequired: true } },
      {
        name: 'parent',
        children: [district],
        options: [{ name: 'option', isRequired: true }],
      },
    ];
    expect(extractMandatoryFields(fields)).toEqual([age, district]);
    expect(extractMandatoryFields(null)).toEqual([]);
  });

  it('looks up only the exact form field name in the profile', () => {
    const profile = { age: 25, first_name: 'Mitra' };
    expect(getValue(profile, 'age')).toBe(25);
    expect(getValue(profile, 'Age')).toBeUndefined();
    expect(getValue(profile, 'First Name')).toBeUndefined();
  });

  it('accepts age when all mandatory fields are populated', async () => {
    await expect(isMandatoryProfileComplete()).resolves.toBe(true);
    expect(schemaRead).toHaveBeenCalledWith('teacher', 'registration', {
      throwOnError: true,
    });
    expect(fetchProfile).toHaveBeenCalledWith(
      expect.stringContaining('/user/v1/user/read'),
      expect.objectContaining({
        headers: expect.objectContaining({ 'X-auth-token': 'token' }),
      })
    );
  });

  it.each([{}, { age: null }, { age: '' }, { age: ' ' }, { age: [] }])(
    'rejects missing/empty age in %j',
    async (profile) => {
      fetchProfile.mockResolvedValue(profileResponse(profile));
      await expect(isMandatoryProfileComplete()).resolves.toBe(false);
    }
  );

  it('requires every mandatory value and accepts numeric zero and false', async () => {
    jest.mocked(schemaRead).mockResolvedValue(
      formResponse([
        { name: 'age', isRequired: true },
        { name: 'consent', isRequired: true },
      ])
    );
    fetchProfile.mockResolvedValue(profileResponse({ age: 0, consent: false }));
    await expect(isMandatoryProfileComplete()).resolves.toBe(true);
    fetchProfile.mockResolvedValue(profileResponse({ age: 0 }));
    await expect(isMandatoryProfileComplete()).resolves.toBe(false);
  });

  it('ignores nested keys when checking the flat fields array', async () => {
    jest.mocked(schemaRead).mockResolvedValue(
      formResponse([
        { name: 'age', isRequired: true },
        {
          groups: [
            {
              fields: [{ name: 'nested', isRequired: true }],
            },
          ],
        },
      ])
    );
    fetchProfile.mockResolvedValue(profileResponse({ age: 25 }));
    await expect(isMandatoryProfileComplete()).resolves.toBe(true);
  });

  it('does not search custom fields when the profile key is empty or missing', () => {
    const profile = { age: '', customFields: [{ name: 'age', value: 25 }] };
    expect(getValue(profile, 'age')).toBe('');
    expect(
      getValue({ customFields: profile.customFields }, 'age')
    ).toBeUndefined();
  });

  it('treats an empty successful profile body as incomplete', async () => {
    fetchProfile.mockResolvedValue(profileResponse(undefined));
    await expect(isMandatoryProfileComplete()).resolves.toBe(false);
  });

  it('propagates profile network/JSON failures for the redirect error handler', async () => {
    fetchProfile.mockRejectedValue(new Error('Network error'));
    await expect(isMandatoryProfileComplete()).rejects.toThrow('Network error');
    fetchProfile.mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => 'invalid JSON',
    });
    await expect(isMandatoryProfileComplete()).rejects.toThrow();
  });

  it.each([{ fields: [] }, { fields: [{ name: 'age', isRequired: false }] }])(
    'treats a schema with no mandatory fields as complete',
    async ({ fields }) => {
      jest.mocked(schemaRead).mockResolvedValue(formResponse(fields));
      fetchProfile.mockResolvedValue(profileResponse(undefined));
      await expect(isMandatoryProfileComplete()).resolves.toBe(true);
    }
  );

  it.each([404, 204])(
    'treats a missing profile (%s) as incomplete',
    async (status) => {
      fetchProfile.mockResolvedValue(profileResponse(undefined, status));
      await expect(isMandatoryProfileComplete()).resolves.toBe(false);
    }
  );

  it('rejects a profile server failure', async () => {
    fetchProfile.mockResolvedValue(profileResponse(undefined, 500));
    await expect(isMandatoryProfileComplete()).rejects.toThrow(
      'Could not read the profile'
    );
  });

  it.each(['form', 'profile'])(
    'handles a %s 401 without waiting for the other request',
    async (source) => {
      const originalLocation = window.location;
      const replace = jest.fn();
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: {
          origin: originalLocation.origin,
          hostname: originalLocation.hostname,
          replace,
        },
      });
      if (source === 'form') {
        jest
          .mocked(schemaRead)
          .mockRejectedValue({ response: { status: 401 } });
        fetchProfile.mockReturnValue(new Promise(() => undefined));
      } else {
        jest.mocked(schemaRead).mockReturnValue(new Promise(() => undefined));
        fetchProfile.mockResolvedValue(profileResponse(undefined, 401));
      }
      try {
        await expect(isMandatoryProfileComplete()).rejects.toBeInstanceOf(
          UnauthorizedError
        );
        expect(replace).toHaveBeenCalledWith(
          `${originalLocation.origin}?unAuth=true`
        );
        expect(localStorage.length).toBe(1);
        expect(localStorage.getItem('flow')).toBe('teacher');
        expect(localStorage.getItem('accToken')).toBeNull();
      } finally {
        Object.defineProperty(window, 'location', {
          configurable: true,
          value: originalLocation,
        });
      }
    }
  );

  it('rejects a failed form request rather than treating it as an empty schema', async () => {
    jest.mocked(schemaRead).mockRejectedValue(new Error('Offline'));
    await expect(isMandatoryProfileComplete()).rejects.toThrow('Offline');
    jest.mocked(schemaRead).mockResolvedValue(new Error('Failed'));
    await expect(isMandatoryProfileComplete()).rejects.toThrow(
      'Could not read the profile form'
    );
  });

  it('starts both requests before either finishes', async () => {
    let finishForm!: (value: unknown) => void;
    let finishProfile!: (value: Response) => void;
    jest.mocked(schemaRead).mockReturnValue(
      new Promise((resolve) => {
        finishForm = resolve;
      })
    );
    fetchProfile.mockReturnValue(
      new Promise((resolve) => {
        finishProfile = resolve;
      })
    );
    const check = isMandatoryProfileComplete();
    expect(schemaRead).toHaveBeenCalledTimes(1);
    expect(fetchProfile).toHaveBeenCalledTimes(1);
    finishForm(formResponse([{ name: 'age', isRequired: true }]));
    finishProfile(profileResponse({ age: 25 }));
    await expect(check).resolves.toBe(true);
  });
});
