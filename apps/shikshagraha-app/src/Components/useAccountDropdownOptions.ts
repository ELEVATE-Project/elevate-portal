import { useApiEffect } from './useApiEffect';
import { apiFetch as fetch } from '../services/networkClient';
import { useRef, type Dispatch, type SetStateAction } from 'react';
import { API_ENDPOINTS } from '../utils/API/APIEndpoints';
import { translatePipe } from '../utils/translatePipe';

type EntityId = string | number;
interface Entity {
  _id?: EntityId;
  id?: EntityId;
  value?: EntityId;
  externalId?: EntityId;
  name?: unknown;
  label?: unknown;
}
interface EntityOption {
  value: EntityId;
  label: string;
  _originalData: Entity;
}
interface DropdownField {
  name: string;
  dependsOn?: string | null;
  isEditable?: boolean;
}
type FieldUiSchema = {
  'ui:disabled'?: boolean;
  'ui:options'?: { enumOptions?: EntityOption[]; [key: string]: unknown };
  [key: string]: unknown;
};
export type AccountDropdownUiSchema = Record<string, FieldUiSchema>;
type EntityResponse = { result?: Entity[] | { data?: Entity[] } };

const hasId = (value: unknown): value is EntityId =>
  (typeof value === 'string' && value.trim() !== '') ||
  typeof value === 'number';

function resolveParentId(
  value: unknown,
  options: EntityOption[]
): EntityId | undefined {
  const reference =
    value && typeof value === 'object' ? (value as Entity) : undefined;
  if (hasId(reference?._id)) return reference._id;
  const candidates = reference
    ? [
        reference.id,
        reference.value,
        reference.externalId,
        reference.name,
        reference.label,
      ]
    : [value];
  const match = options.find((option) =>
    candidates.some(
      (candidate) =>
        hasId(candidate) &&
        [
          option.value,
          option.label,
          option._originalData.externalId,
          ...(option._originalData.name &&
          typeof option._originalData.name === 'object'
            ? Object.values(option._originalData.name)
            : [option._originalData.name]),
        ].some((key) => hasId(key) && String(key) === String(candidate))
    )
  );
  return (
    match?._originalData._id ??
    match?._originalData.id ??
    match?.value ??
    (hasId(reference?.id) ? reference.id : undefined)
  );
}

export function useAccountDropdownOptions(
  fields: DropdownField[],
  formData: Record<string, unknown>,
  language: string,
  setUiSchema: Dispatch<SetStateAction<AccountDropdownUiSchema>>
) {
  const cache = useRef(new Map<string, Promise<EntityResponse>>());
  const parentValues = JSON.stringify(
    fields.map((field) => (field.dependsOn ? formData[field.dependsOn] : null))
  );

  useApiEffect(() => {
    if (!fields.length) return;
    let cancelled = false;
    const tenantId = localStorage.getItem('tenantCode') || '';
    const savedParents: unknown[] = JSON.parse(parentValues);
    const parentsByField = new Map(
      fields.map((field, index) => [field.name, savedParents[index]])
    );
    const pending = new Map<string, Promise<EntityOption[]>>();
    const updateOptions = (
      field: DropdownField,
      options: EntityOption[],
      disabled: boolean
    ) => {
      if (cancelled) return;
      setUiSchema((prev) => ({
        ...prev,
        [field.name]: {
          ...prev[field.name],
          'ui:disabled': disabled,
          'ui:options': {
            ...prev[field.name]?.['ui:options'],
            enumOptions: options,
          },
        },
      }));
    };

    const loadOptions = (
      field: DropdownField,
      ancestors: string[] = []
    ): Promise<EntityOption[]> => {
      if (ancestors.includes(field.name)) return Promise.resolve([]);
      const existing = pending.get(field.name);
      if (existing) return existing;
      const request = (async () => {
        try {
          let parentId: EntityId | undefined;
          if (field.dependsOn) {
            updateOptions(field, [], true);
            const parentValue = parentsByField.get(field.name);
            if (parentValue == null || parentValue === '') return [];
            parentId = resolveParentId(parentValue, []);
            if (parentId === undefined) {
              const parentField = fields.find(
                (candidate) => candidate.name === field.dependsOn
              );
              const options = parentField
                ? await loadOptions(parentField, [...ancestors, field.name])
                : [];
              parentId = resolveParentId(parentValue, options);
            }
            if (cancelled || parentId === undefined) return [];
          }
          const url = field.dependsOn
            ? API_ENDPOINTS.subEntityList(String(parentId), field.name)
            : API_ENDPOINTS.entityListByType(field.name);
          const key = `${tenantId}:${url}`;
          let response = cache.current.get(key);
          if (!response) {
            response = fetch(url, { headers: { tenantId } }).then((result) => {
              if (!result.ok)
                throw new Error(`Options request failed: ${result.status}`);
              return result.json();
            });
            cache.current.set(key, response);
            response.catch(() => cache.current.delete(key));
          }
          const body = await response;
          const result = Array.isArray(body.result)
            ? body.result
            : body.result?.data ?? [];
          const options = result.flatMap((item) => {
            const value = item._id ?? item.id ?? item.value ?? item.externalId;
            return hasId(value)
              ? [
                  {
                    value,
                    label: translatePipe(
                      item.name ?? item.label,
                      language,
                      String(value)
                    ),
                    _originalData: item,
                  },
                ]
              : [];
          });
          updateOptions(field, options, field.isEditable === false);
          return options;
        } catch (error) {
          if (!cancelled) {
            console.error(`Unable to load options for ${field.name}:`, error);
            updateOptions(
              field,
              [],
              Boolean(field.dependsOn) || field.isEditable === false
            );
          }
          return [];
        }
      })();
      pending.set(field.name, request);
      return request;
    };
    fields.forEach((field) => {
      void loadOptions(field);
    });
    return () => {
      cancelled = true;
    };
    // Only parent values affect option requests; loading options never changes
    // form data or restarts this effect, so saved dependent selections survive.
  }, [fields, parentValues, language, setUiSchema]);
}
