import { useState } from 'react';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import {
  useAccountDropdownOptions,
  type AccountDropdownUiSchema,
} from './useAccountDropdownOptions';

jest.mock('@shared-lib', () => ({ getEnvValue: () => '' }));

const fields = [{ name: 'state' }, { name: 'district', dependsOn: 'state' }];
const rootUrl =
  '/entity-management/v1/entities/entityListBasedOnEntityType?entityType=state';
const childUrl = (id: string) =>
  `/entity-management/v1/entities/subEntityList/${id}?type=district`;
const states = [
  {
    _id: 'state-1',
    name: { en: 'State One', hi: 'राज्य एक' },
    externalId: 'S1',
  },
  { _id: 'state-2', name: 'State Two', externalId: 'S2' },
];
const districts = [{ _id: 'district-1', name: 'District One' }];
const response = (data: unknown[]) => ({
  ok: true,
  json: async () => ({ result: { data } }),
});

function setup(
  values: Record<string, unknown>,
  schemaFields: Parameters<typeof useAccountDropdownOptions>[0] = fields
) {
  return renderHook(
    ({ values: currentValues, language }) => {
      const [ui, setUi] = useState<AccountDropdownUiSchema>({});
      useAccountDropdownOptions(schemaFields, currentValues, language, setUi);
      return ui;
    },
    { initialProps: { values, language: 'en' } }
  );
}

describe('Account dependent dropdown options', () => {
  const originalFetch = global.fetch;
  const fetchOptions = jest.fn();
  beforeEach(() => {
    localStorage.setItem('tenantCode', 'tenant');
    global.fetch = fetchOptions;
    fetchOptions.mockReset().mockImplementation(async (url: string) => {
      if (url === rootUrl) return response(states);
      if (url === childUrl('state-1')) return response(districts);
      if (url === childUrl('state-2'))
        return response([{ _id: 'district-2', name: 'District Two' }]);
      throw new Error(`Unexpected options URL: ${url}`);
    });
  });
  afterEach(() => {
    cleanup();
    global.fetch = originalFetch;
  });

  it.each([
    { parent: 'state-1' },
    { parent: 'State One' },
    { parent: 'S1' },
    { parent: { _id: 'state-1', name: 'State One' } },
    { parent: { id: 'state-1', label: 'State One' } },
    { parent: { value: 'state-1', label: 'State One' } },
    { parent: { value: 'State One', label: 'State One' } },
  ])(
    'loads dependent options for a saved parent $parent',
    async ({ parent }) => {
      const values = Object.freeze({ state: parent, district: 'District One' });
      const { result } = setup(values);
      await waitFor(() =>
        expect(
          result.current.district?.['ui:options']?.enumOptions?.[0]?.value
        ).toBe('district-1')
      );
      expect(result.current.district?.['ui:disabled']).toBe(false);
      expect(fetchOptions).toHaveBeenCalledWith(childUrl('state-1'), {
        headers: { tenantId: 'tenant' },
      });
      expect(values.state).toBe(parent);
      expect(values.district).toBe('District One');
      expect(fetchOptions).toHaveBeenCalledTimes(2);
    }
  );

  it('waits for asynchronous parent options before resolving a saved label', async () => {
    let finish!: (value: ReturnType<typeof response>) => void;
    fetchOptions.mockImplementation((url: string) =>
      url === rootUrl
        ? new Promise((resolve) => {
            finish = resolve;
          })
        : Promise.resolve(response(districts))
    );
    const { result } = setup({ state: 'State One', district: 'District One' });
    expect(fetchOptions).toHaveBeenCalledTimes(1);
    expect(result.current.district?.['ui:disabled']).toBe(true);
    await act(async () => {
      finish(response(states));
    });
    await waitFor(() =>
      expect(result.current.district?.['ui:disabled']).toBe(false)
    );
    expect(fetchOptions).toHaveBeenCalledWith(
      childUrl('state-1'),
      expect.anything()
    );
  });

  it('loads options when Profile Read arrives after the form mounts', async () => {
    const { result, rerender } = setup({});
    await waitFor(() =>
      expect(result.current.state?.['ui:options']?.enumOptions?.length).toBe(2)
    );
    expect(fetchOptions).toHaveBeenCalledTimes(1);
    rerender({
      values: { state: 'State One', district: 'District One' },
      language: 'en',
    });
    await waitFor(() =>
      expect(result.current.district?.['ui:options']?.enumOptions?.length).toBe(
        1
      )
    );
    expect(fetchOptions).toHaveBeenCalledTimes(2);
  });

  it('resolves saved labels through multiple dependency levels regardless of schema order', async () => {
    const blockUrl =
      '/entity-management/v1/entities/subEntityList/district-1?type=block';
    const implementation = fetchOptions.getMockImplementation()!;
    fetchOptions.mockImplementation((url: string) =>
      url === blockUrl
        ? Promise.resolve(response([{ _id: 'block-1', name: 'Block One' }]))
        : implementation(url)
    );
    const { result } = setup(
      { state: 'State One', district: 'District One', block: 'Block One' },
      [
        { name: 'block', dependsOn: 'district' },
        { name: 'district', dependsOn: 'state' },
        { name: 'state' },
      ]
    );
    await waitFor(() =>
      expect(
        result.current.block?.['ui:options']?.enumOptions?.[0]?.value
      ).toBe('block-1')
    );
    expect(result.current.district?.['ui:disabled']).toBe(false);
    expect(result.current.block?.['ui:disabled']).toBe(false);
    expect(fetchOptions).toHaveBeenCalledTimes(3);
  });

  it('ignores an old child response after the parent changes', async () => {
    let finishOld!: (value: ReturnType<typeof response>) => void;
    const implementation = fetchOptions.getMockImplementation()!;
    fetchOptions.mockImplementation((url: string) =>
      url === childUrl('state-1')
        ? new Promise((resolve) => {
            finishOld = resolve;
          })
        : implementation(url)
    );
    const { result, rerender } = setup({ state: 'State One' });
    await waitFor(() =>
      expect(fetchOptions).toHaveBeenCalledWith(
        childUrl('state-1'),
        expect.anything()
      )
    );
    rerender({ values: { state: 'State Two' }, language: 'en' });
    await waitFor(() =>
      expect(
        result.current.district?.['ui:options']?.enumOptions?.[0]?.value
      ).toBe('district-2')
    );
    await act(async () => {
      finishOld(response(districts));
    });
    expect(
      result.current.district?.['ui:options']?.enumOptions?.[0]?.value
    ).toBe('district-2');
  });

  it('does not request dependent options without a parent or for an unresolved label', async () => {
    const { result, rerender } = setup({});
    await waitFor(() =>
      expect(result.current.state?.['ui:options']?.enumOptions?.length).toBe(2)
    );
    rerender({ values: { state: 'Unknown State' }, language: 'en' });
    await waitFor(() =>
      expect(result.current.district?.['ui:disabled']).toBe(true)
    );
    expect(fetchOptions).toHaveBeenCalledTimes(1);
  });

  it('preserves noneditable child fields after loading options', async () => {
    const { result } = setup({ state: 'State One' }, [
      fields[0]!,
      { ...fields[1]!, isEditable: false },
    ]);
    await waitFor(() =>
      expect(result.current.district?.['ui:options']?.enumOptions?.length).toBe(
        1
      )
    );
    expect(result.current.district?.['ui:disabled']).toBe(true);
  });

  it('can match a saved English label when the selected language is Hindi', async () => {
    const { result, rerender } = setup({ state: 'State One' });
    await waitFor(() =>
      expect(result.current.district?.['ui:options']?.enumOptions?.length).toBe(
        1
      )
    );
    rerender({ values: { state: 'State One' }, language: 'hi' });
    await waitFor(() =>
      expect(
        result.current.state?.['ui:options']?.enumOptions?.[0]?.label
      ).toBe('राज्य एक')
    );
    expect(result.current.district?.['ui:disabled']).toBe(false);
    expect(fetchOptions).toHaveBeenCalledTimes(2);
  });
});
