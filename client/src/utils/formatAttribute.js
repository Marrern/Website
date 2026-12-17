import LISTING_ATTRIBUTES from '../../../shared/listingAttributes.json';

const isEmpty = (value) => value === undefined || value === null || value === '';

function formatRawValue(value) {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return String(value)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function translateOption(value, option, t) {
  const fallback = option?.label || formatRawValue(value);
  return t ? t(`option.${value}`, {}, fallback) : fallback;
}

export function getAttributeLabel(categorySlug, fieldName, value, t) {
  if (isEmpty(value)) return null;

  const fields = LISTING_ATTRIBUTES[categorySlug] || [];
  const field = fields.find((item) => item.name === fieldName);
  if (!field) return formatRawValue(value);

  if (field.type === 'select' || field.type === 'multiselect') {
    const values = Array.isArray(value) ? value : [value];
    return values.map((item) => {
      const option = field.options?.find((candidate) => String(candidate.value) === String(item));
      return translateOption(item, option, t);
    }).join(', ');
  }

  if (field.type === 'checkbox' || field.type === 'boolean') {
    const checked = value === true || value === 'true' || value === 1 || value === '1';
    const fallback = checked ? 'Yes' : 'No';
    return t ? t(checked ? 'option.yes' : 'option.no', {}, fallback) : fallback;
  }

  if (field.type === 'number' && field.unit) {
    return `${value} ${field.unit}`;
  }

  return formatRawValue(value);
}

export function formatVehicleValue(value, t) {
  if (isEmpty(value)) return null;
  const fallback = formatRawValue(value);
  return t ? t(`option.${value}`, {}, fallback) : fallback;
}
