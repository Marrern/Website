import LISTING_ATTRIBUTES from '../../../shared/listingAttributes.json';

export function getAttributeLabel(categorySlug, fieldName, value, t) {
  if (value === undefined || value === null || value === '') return null;

  const fields = LISTING_ATTRIBUTES[categorySlug] || [];
  const field = fields.find((f) => f.name === fieldName);
  if (!field) return formatRawValue(value);

  if (field.type === 'select' || field.type === 'multiselect') {
    const values = Array.isArray(value) ? value : [value];
    const labels = values.map((v) => {
      const option = field.options?.find((opt) => opt.value === v);
      if (option) {
        const translated = t(`option.${option.value}`);
        return translated === `option.${option.value}` ? formatRawValue(option.value) : translated;
      }
      const translated = t(`option.${v}`);
      return translated === `option.${v}` ? formatRawValue(v) : translated;
    });
    return labels.join(', ');
  }

  if (field.type === 'checkbox') {
    return value === true || value === 'true' ? t('option.yes') : t('option.no');
  }

  if (field.type === 'number' && field.unit) {
    return `${value} ${field.unit}`;
  }

  return formatRawValue(value);
}

function formatRawValue(value) {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return String(value)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function formatVehicleValue(value, t) {
  if (value === undefined || value === null || value === '') return null;
  const translated = t(`option.${value}`);
  return translated === `option.${value}`
    ? formatRawValue(value)
    : translated;
}