const toCamelCase = (str: string) => {
  return str
    .replace(/(?:^\w|[A-Z]|\b\w|\s+|\-|\_|\s+)/g, (match, index) =>
      index === 0 ? match.toLowerCase() : match.toUpperCase()
    )
    .replace(/\s+/g, '')
    .replace(/[\-_]+/g, '');
};
interface SubroleData {
  data: any[];
}
export const generateRJSFSchema = (
  fields: any[],
  rolesValue: string,
  rolesData?: any[],
  subrolesData?: SubroleData,
  language = 'en',
  isUpdate = false
) => {
  // Convert backend field definitions into RJSF schema/UI schema pairs while
  // retaining translation, required-field, and server editability rules.
  const schema: any = {
    type: 'object',
    properties: {},
    required: [],
  };

  const uiSchema: any = {};
  const fieldNameToFieldIdMapping: Record<string, string> = {};
  const translate = (value: any, fallback: string = '') =>
    translatePipe(value, language, fallback);

  if (!Array.isArray(fields)) {
    console.error('Expected fields to be an array, got:', fields);
    return { schema, uiSchema, fieldNameToFieldIdMapping };
  }

  fields
    .filter((f) => f.coreField === 1 || f.coreField === 0)
    .sort((a, b) => Number(a.order) - Number(b.order))
    .forEach((field) => {
      const {
        name,
        label,
        type,
        isRequired,
        required,
        placeholder,
        pattern,
        policyMsg,
        options,
        isMultiSelect,
        fieldId,
        isEditable,
        validation,
      } = field;
      const isFieldDisabled = isEditable === false;

      const fieldSchema: any = {
        title: translate(label, name),
        type: isMultiSelect ? 'array' : ['string', 'object'],
        fieldName: name,
        fieldId,
        fieldInputType: type,
      };
      // Handle Role field
      if (!isUpdate && name === 'Role') {
        if (!rolesData || !rolesData.length) {
          console.error('Missing or empty rolesData for Role field');
          return;
        }

        const validRoles = rolesData.filter((role) => role.externalId);
        const roleEnums = validRoles.map((role) => role.externalId);

        fieldSchema.enum = roleEnums;

        const defaultRole =
          validRoles.find((r) => r.externalId === rolesValue) ?? validRoles[0];
        if (defaultRole) {
          fieldSchema.default = defaultRole.externalId;
        }
        localStorage.setItem('role', defaultRole._id);
        const fieldIsRequired =
          isRequired ||
          (validation &&
            typeof validation === 'object' &&
            validation.isRequired === true);
        fieldSchema.isRequired = fieldIsRequired;
        if (fieldIsRequired) schema.required.push(name);
        schema.properties[name] = fieldSchema;

        uiSchema[name] = {
          'ui:widget': 'CustomSingleSelectWidget',
          'ui:disabled': isFieldDisabled,
          'ui:options': {
            enumOptions: validRoles.map((role) => ({
              value: role.externalId,
              label: translate(role.name, String(role.externalId)),
              _originalData: role,
            })),
          },
        };

        return; // Done handling Role
      }

      // Handle Sub-Role field
      if (!isUpdate && name === 'Sub-Role') {
        // Make it an array type for multiselect
        fieldSchema.type = 'array';
        fieldSchema.items = {
          type: ['string', 'object'],
        };
        fieldSchema.uniqueItems = true;

        // Only show if a role is selected
        if (rolesValue) {
          uiSchema[name] = {
            'ui:widget': 'CustomMultiSelectWidget',
            'ui:disabled': isFieldDisabled,
            'ui:options': {
              enumOptions:
                subrolesData?.data?.map((subrole: any) => ({
                  value: subrole._id ?? subrole.externalId,
                  label: translate(
                    subrole.name,
                    String(subrole._id ?? subrole.externalId)
                  ),
                  _originalData: subrole, // Keep original data if needed
                })) ?? [],
            },
          };
        } else {
          uiSchema[name] = {
            'ui:widget': 'hidden',
            'ui:disabled': isFieldDisabled,
          };
        }
        const fieldIsRequired =
          isRequired ||
          (validation &&
            typeof validation === 'object' &&
            validation.isRequired === true);
        fieldSchema.isRequired = fieldIsRequired;
        if (fieldIsRequired) schema.required.push(name);
        schema.properties[name] = fieldSchema;
        return;
      }

      // Handle generic drop_down field
      if (type === 'drop_down') {
        const enumValues = options?.map((option: any) => option.value) || [];
        const enumNames =
          options?.map(
            (option: any) =>
              option.value.charAt(0).toUpperCase() + option.value.slice(1)
          ) || [];

        if (isMultiSelect) {
          fieldSchema.items = {
            type: isUpdate ? ['string', 'object'] : 'drop_down',
            ...(!isUpdate ? { enum: enumValues, enumNames } : {}),
          };
          fieldSchema.uniqueItems = true;
        } else if (!isUpdate) {
          fieldSchema.enum = enumValues;
        }
      }

      // Handle pattern
      if (pattern && !(isUpdate && type === 'drop_down')) {
        fieldSchema.pattern = pattern;
      }
      if (policyMsg) {
        fieldSchema.policyMsg = translate(policyMsg);
      }
      const fieldIsRequired =
        isRequired ||
        (isUpdate && required === true) ||
        (validation &&
          typeof validation === 'object' &&
          (validation.isRequired === true || (isUpdate && validation.required === true)));
      fieldSchema.isRequired = fieldIsRequired;
      if (fieldIsRequired) schema.required.push(name);
      schema.properties[name] = fieldSchema;

      // Configure UI widget
      uiSchema[name] = {
        'ui:disabled': isFieldDisabled,
        'ui:placeholder': translate(placeholder),
        'ui:readonly': [
          'School',
          'Cluster',
          'District',
          'Block',
          'State',
        ].includes(name),
        'ui:widget':
          name === 'Udise'
            ? 'UdiaseWithButton'
            : type === 'password'
            ? 'password'
            : isMultiSelect
            ? 'CustomMultiSelectWidget'
            : type === 'drop_down'
            ? 'CustomSingleSelectWidget'
            : 'CustomTextFieldWidget',
      };
      if (uiSchema[name]['ui:widget'] === 'CustomTextFieldWidget') {
        // The widget displays its own inline errors. Hide only RJSF's extra
        // error list; the widget still receives errors and validation runs.
        uiSchema[name]['ui:hideError'] = true;
      }
      // Track field ID
      if (fieldId) {
        fieldNameToFieldIdMapping[name] = fieldId;
      }

    });

  uiSchema['ui:options'] = {
    submitButtonOptions: {
      norender: true,
    },
  };

  return { schema, uiSchema, fieldNameToFieldIdMapping };
};
import { translatePipe } from './translatePipe';
