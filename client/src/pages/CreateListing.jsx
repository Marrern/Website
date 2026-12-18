import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { toast } from 'react-hot-toast';
import { ChevronLeft, Plus, Trash2 } from 'lucide-react';
import LISTING_ATTRIBUTES from '../../../shared/listingAttributes.json';
import LocationAutocomplete from '../components/LocationAutocomplete';
import { useLanguage } from '../context/LanguageContext';
import { PageCardSkeleton } from '../components/LoadingSkeletons';
import { ErrorState } from '../components/AsyncState';
import { LISTING_FALLBACK_IMAGE } from '../utils/listingImage';

const CONDITIONS = [
  { value: 'new', label: 'New' },
  { value: 'like_new', label: 'Like New' },
  { value: 'used', label: 'Used' },
  { value: 'for_parts', label: 'For Parts / Not Working' },
];

const VEHICLE_FIELDS = [
  { name: 'make', label: 'Make', required: true, placeholder: 'e.g. Toyota' },
  { name: 'model', label: 'Model', required: true, placeholder: 'e.g. Yaris' },
  { name: 'year', label: 'Year', type: 'number', required: true, min: 1950, max: new Date().getFullYear() + 1 },
  { name: 'mileage_km', label: 'Mileage (km)', type: 'number', required: true, min: 0, max: 2000000 },
  {
    name: 'fuel_type',
    label: 'Fuel type',
    required: true,
    options: [
      ['petrol', 'Petrol'], ['diesel', 'Diesel'], ['hybrid', 'Hybrid'],
      ['plug_in_hybrid', 'Plug-in hybrid'], ['electric', 'Electric'], ['lpg', 'LPG'], ['other', 'Other'],
    ],
  },
  { name: 'transmission', label: 'Transmission', required: true, options: [['manual', 'Manual'], ['automatic', 'Automatic']] },
  {
    name: 'body_type',
    label: 'Body type',
    required: true,
    options: [
      ['hatchback', 'Hatchback'], ['saloon', 'Saloon'], ['estate', 'Estate'],
      ['suv', 'SUV'], ['coupe', 'Coupe'], ['convertible', 'Convertible'], ['van', 'Van'], ['other', 'Other'],
    ],
  },
  { name: 'trim', label: 'Trim / version', placeholder: 'Optional' },
  { name: 'engine_cc', label: 'Engine size (cc)', type: 'number', min: 0, max: 10000 },
  { name: 'power_hp', label: 'Power (hp)', type: 'number', min: 0, max: 2000 },
  {
    name: 'drivetrain',
    label: 'Drivetrain',
    options: [
      ['front_wheel', 'Front-wheel drive'], ['rear_wheel', 'Rear-wheel drive'],
      ['all_wheel', 'All-wheel drive'], ['four_wheel', 'Four-wheel drive'], ['other', 'Other'],
    ],
  },
  { name: 'color', label: 'Colour', placeholder: 'Optional' },
  { name: 'doors', label: 'Doors', options: [['2', '2'], ['3', '3'], ['4', '4'], ['5', '5']] },
  { name: 'seats', label: 'Seats', type: 'number', min: 1, max: 9 },
  { name: 'owners', label: 'Previous owners', type: 'number', min: 1, max: 100 },
  { name: 'registration_year', label: 'First registration year', type: 'number', min: 1950, max: new Date().getFullYear() + 1 },
  { name: 'vrt_valid_until', label: 'VRT valid until', type: 'date' },
  {
    name: 'service_history',
    label: 'Service history',
    options: [['full', 'Full'], ['partial', 'Partial'], ['none', 'None'], ['unknown', 'Unknown']],
  },
];

const CreateListing = () => {
  const { t, categoryName } = useLanguage();
  const { id: listingId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const isEdit = Boolean(listingId);
  const [categories, setCategories] = useState([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoriesError, setCategoriesError] = useState(false);
  const [parentCategoryId, setParentCategoryId] = useState('');
  const [loading, setLoading] = useState(false);
  const [images, setImages] = useState([]);
  const [vehicleDetails, setVehicleDetails] = useState({});
  const [listingAttributes, setListingAttributes] = useState({});
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    price: '',
    category_id: '',
    condition: 'used',
    location: '',
    location_latitude: null,
    location_longitude: null,
  });

  useEffect(() => {
    let active = true;
    const loadFormData = async () => {
      setCategoriesLoading(true);
      setCategoriesError(false);
      try {
        const categoryResponse = await api.get('/categories');
        const categoryList = categoryResponse.data.categories || [];
        if (!active) return;
        setCategories(categoryList);

        if (!listingId) return;
        const listingResponse = await api.get(`/listings/${listingId}`);
        if (!active) return;
        const listing = listingResponse.data.listing;
        const category = categoryList
          .flatMap((parent) => [parent, ...(parent.subcategories || [])])
          .find((item) => item.id === listing.category_id);
        setParentCategoryId(category?.parent_id || category?.id || '');
        setFormData({
          title: listing.title || '',
          description: listing.description || '',
          price: listing.price?.toString() || '',
          category_id: category?.parent_id ? category.id : '',
          condition: listing.condition || 'used',
          location: listing.location || '',
          location_latitude: listing.location_latitude ?? null,
          location_longitude: listing.location_longitude ?? null,
        });
        setImages(listing.images || []);
        setVehicleDetails(listing.vehicle_details || {});
        setListingAttributes(listing.attributes || {});
      } catch {
        setCategoriesError(true);
        toast.error(listingId ? t('form.load_listing_failed') : t('form.load_categories_failed'));
      } finally {
        if (active) setCategoriesLoading(false);
      }
    };

    loadFormData();
    return () => { active = false; };
  }, [listingId]);

  if (categoriesLoading) return <div className="mx-auto max-w-4xl py-4"><PageCardSkeleton count={4} /></div>;
  if (categoriesError) return <div className="mx-auto max-w-2xl py-10"><ErrorState title="Listing form unavailable" description="We could not load the categories needed for this form." onRetry={() => window.location.reload()} /></div>;

  const selectedParentCategory = categories.find((category) => category.id === parentCategoryId);
  const subcategories = selectedParentCategory?.subcategories || [];
  const selectedSubcategory = subcategories.find((subcategory) => subcategory.id === formData.category_id);
  const isCarListing = selectedSubcategory?.slug === 'cars';
  const isPetAdoptionListing = /adoption.*rehom|rehom.*adoption/i.test(
    `${selectedSubcategory?.slug || ''} ${selectedSubcategory?.name || ''}`
  );
  const attributeFields = (isCarListing
    ? []
    : LISTING_ATTRIBUTES[selectedSubcategory?.slug] || LISTING_ATTRIBUTES[selectedParentCategory?.slug] || [])
    .filter((field) => field.name !== 'condition');

  const handleImageChange = async (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    const availableSlots = 5 - images.length;
    if (files.length > availableSlots) {
      toast.error(t('form.max_photos'));
    }

    try {
      const selectedFiles = files.slice(0, availableSlots);
      const dataUrls = await Promise.all(selectedFiles.map((file) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Could not read the selected photo'));
        reader.readAsDataURL(file);
      })));
      setImages((currentImages) => [...currentImages, ...dataUrls]);
    } catch (error) {
      toast.error(t('form.read_photo_failed'));
    }
  };

  const removeImage = (index) => {
    setImages((currentImages) => currentImages.filter((_, imageIndex) => imageIndex !== index));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setLoading(true);
    try {
      const listingData = {
        ...formData,
        images: images.length > 0 ? images : [LISTING_FALLBACK_IMAGE],
        vehicle_details: isCarListing ? vehicleDetails : null,
        attributes: listingAttributes,
        seller_id: user.id,
      };

      if (isEdit) {
        await api.put(`/listings/${listingId}`, listingData);
        toast.success(t('form.updated'));
      } else {
        await api.post('/listings', listingData);
        toast.success(t('form.created'));
      }
      navigate('/my-listings');
    } catch (error) {
      toast.error(error.response?.data?.message || t('form.save_failed'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div className="flex items-center gap-2">
        <Link to={isEdit ? `/listings/${listingId}` : '/'} className="flex items-center text-maltablue hover:underline">
          <ChevronLeft size={16} /> {t('form.back')}
        </Link>
        <h1 className="text-xl font-bold text-gray-900">{isEdit ? t('form.edit_title') : t('form.create_title')}</h1>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div>
            <label htmlFor="listing-title" className="mb-1 block text-sm font-medium text-gray-700">{t('form.title')} *</label>
            <input
              id="listing-title"
              type="text"
              required
              className="input"
              value={formData.title}
              onChange={(event) => setFormData({ ...formData, title: event.target.value })}
              placeholder={t('form.title_placeholder')}
            />
          </div>
          <div>
            <label htmlFor="listing-price" className="mb-1 block text-sm font-medium text-gray-700">{t('form.price')} *</label>
            <input
              id="listing-price"
              type="number"
              min="0"
              required
              className="input"
              value={formData.price}
              onChange={(event) => setFormData({ ...formData, price: event.target.value })}
              placeholder={t('form.price_placeholder')}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div>
            <label htmlFor="listing-category" className="mb-1 block text-sm font-medium text-gray-700">{t('form.category')} *</label>
            <select
              id="listing-category"
              required
              className="input"
              value={parentCategoryId}
              onChange={(event) => {
                setParentCategoryId(event.target.value);
                setFormData({ ...formData, category_id: '' });
                setVehicleDetails({});
                setListingAttributes({});
              }}
            >
              <option value="">{t('form.choose_category')}</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>{category.icon} {categoryName(category.slug, category.name)}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="listing-subcategory" className="mb-1 block text-sm font-medium text-gray-700">{t('form.subcategory')} *</label>
            <select
              id="listing-subcategory"
              required
              disabled={!parentCategoryId}
              className="input"
              value={formData.category_id}
              onChange={(event) => {
                setFormData({ ...formData, category_id: event.target.value });
                setListingAttributes({});
                if (!subcategories.some((subcategory) => subcategory.id === event.target.value && subcategory.slug === 'cars')) {
                  setVehicleDetails({});
                }
              }}
            >
              <option value="">{parentCategoryId ? t('form.choose_subcategory') : t('form.choose_category_first')}</option>
              {subcategories.map((subcategory) => (
                <option key={subcategory.id} value={subcategory.id}>{categoryName(subcategory.slug, subcategory.name)}</option>
              ))}
            </select>
          </div>
        </div>

        {isCarListing && (
          <section aria-labelledby="vehicle-details-heading" className="space-y-4 rounded-xl border border-gray-200 bg-white p-5">
            <div>
              <h2 id="vehicle-details-heading" className="text-lg font-semibold text-gray-900">{t('form.vehicle_details')}</h2>
              <p className="text-sm text-gray-500">{t('form.vehicle_details_help')}</p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {VEHICLE_FIELDS.map((field) => (
                <div key={field.name}>
                  <label htmlFor={`vehicle-${field.name}`} className="mb-1 block text-sm font-medium text-gray-700">
                    {t(`vehicle.${field.name}`, {}, field.label)}{field.required ? ' *' : ''}
                  </label>
                  {field.options ? (
                    <select
                      id={`vehicle-${field.name}`}
                      required={field.required}
                      className="input"
                      value={vehicleDetails[field.name] ?? ''}
                      onChange={(event) => setVehicleDetails({ ...vehicleDetails, [field.name]: event.target.value })}
                    >
                      <option value="">{t('form.choose_value', { value: t(`vehicle.${field.name}`, {}, field.label).toLowerCase() })}</option>
                      {field.options.map(([value, label]) => (
                        <option key={value} value={value}>{t(`option.${value}`, {}, label)}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      id={`vehicle-${field.name}`}
                      type={field.type || 'text'}
                      required={field.required}
                      min={field.min}
                      max={field.max}
                      className="input"
                      placeholder={field.placeholder
                        ? (field.placeholder === 'Optional'
                          ? t('form.optional')
                          : t(`vehicle.${field.name}_placeholder`, {}, field.placeholder))
                        : undefined}
                      value={vehicleDetails[field.name] ?? ''}
                      onChange={(event) => setVehicleDetails({ ...vehicleDetails, [field.name]: event.target.value })}
                    />
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {attributeFields.length > 0 && (
          <section aria-labelledby="listing-attributes-heading" className="space-y-4 rounded-xl border border-gray-200 bg-white p-5">
            <div>
              <h2 id="listing-attributes-heading" className="text-lg font-semibold text-gray-900">{t('form.more_details')}</h2>
              <p className="text-sm text-gray-500">{t('form.optional_details_help')}</p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {attributeFields.map((field) => (
                <div key={field.name}>
                  <label htmlFor={`listing-attribute-${field.name}`} className="mb-1 block text-sm font-medium text-gray-700">
                    {t(`attribute.${field.name}`, {}, field.label)}
                  </label>
                  {field.type === 'select' ? (
                    <select
                      id={`listing-attribute-${field.name}`}
                      className="input"
                      value={listingAttributes[field.name] ?? ''}
                      onChange={(event) => setListingAttributes({ ...listingAttributes, [field.name]: event.target.value })}
                    >
                      <option value="">{t('form.choose_value', { value: t(`attribute.${field.name}`, {}, field.label).toLowerCase() })}</option>
                      {(field.options || []).map((option) => (
                        <option key={option.value} value={option.value}>{t(`option.${option.value}`, {}, option.label)}</option>
                      ))}
                    </select>
                  ) : field.type === 'boolean' || field.type === 'checkbox' ? (
                    <label htmlFor={`listing-attribute-${field.name}`} className="flex min-h-11 items-center gap-3 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700">
                      <input
                        id={`listing-attribute-${field.name}`}
                        type="checkbox"
                        checked={Boolean(listingAttributes[field.name])}
                        onChange={(event) => setListingAttributes({ ...listingAttributes, [field.name]: event.target.checked })}
                        className="h-4 w-4 rounded border-gray-300 text-maltablue focus:ring-maltablue"
                      />
                      <span>{t('option.yes', {}, 'Yes')}</span>
                    </label>
                  ) : field.type === 'multiselect' ? (
                    <div className="grid grid-cols-1 gap-2 rounded-lg border border-gray-200 bg-white p-3 sm:grid-cols-2">
                      {(field.options || []).map((option) => {
                        const selected = Array.isArray(listingAttributes[field.name]) ? listingAttributes[field.name] : [];
                        return (
                          <label key={option.value} className="flex items-center gap-2 text-sm text-gray-700">
                            <input
                              type="checkbox"
                              checked={selected.includes(option.value)}
                              onChange={(event) => setListingAttributes({
                                ...listingAttributes,
                                [field.name]: event.target.checked
                                  ? [...selected, option.value]
                                  : selected.filter((item) => item !== option.value),
                              })}
                              className="h-4 w-4 rounded border-gray-300 text-maltablue focus:ring-maltablue"
                            />
                            <span>{t(`option.${option.value}`, {}, option.label)}</span>
                          </label>
                        );
                      })}
                    </div>
                  ) : (
                    <input
                      id={`listing-attribute-${field.name}`}
                      type={field.type || 'text'}
                      min={field.min}
                      max={field.max || (field.name === 'year' ? new Date().getFullYear() + 1 : undefined)}
                      step={field.step}
                      maxLength={field.maxLength}
                      className="input"
                      placeholder={field.placeholder
                        ? t(`attribute.${field.name}_placeholder`, {}, field.placeholder)
                        : undefined}
                      value={listingAttributes[field.name] ?? ''}
                      onChange={(event) => setListingAttributes({ ...listingAttributes, [field.name]: event.target.value })}
                    />
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {!isPetAdoptionListing && (
          <div>
            <label htmlFor="listing-condition" className="mb-1 block text-sm font-medium text-gray-700">{t('form.condition')}</label>
            <select
              id="listing-condition"
              className="input"
              value={formData.condition}
              onChange={(event) => setFormData({ ...formData, condition: event.target.value })}
            >
              {CONDITIONS.map((condition) => (
                <option key={condition.value} value={condition.value}>{t(`condition.${condition.value}`)}</option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label htmlFor="listing-location" className="mb-1 block text-sm font-medium text-gray-700">{t('form.location')}</label>
          <LocationAutocomplete
            id="listing-location"
            value={formData.location}
            onChange={(location) => setFormData((previous) => ({
              ...previous,
              location,
              location_latitude: null,
              location_longitude: null,
            }))}
            onSelect={({ latitude, longitude }) => setFormData((previous) => ({
              ...previous,
              location_latitude: latitude,
              location_longitude: longitude,
            }))}
          />
          <p id="listing-location-help" className="mt-1 text-xs text-gray-500">
            {t('form.location_help')}
          </p>
        </div>

        <div>
          <label htmlFor="listing-description" className="mb-1 block text-sm font-medium text-gray-700">{t('form.description')} *</label>
          <textarea
            id="listing-description"
            required
            rows={5}
            className="input"
            value={formData.description}
            onChange={(event) => setFormData({ ...formData, description: event.target.value })}
            placeholder={t('form.description_placeholder')}
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">{t('form.photos')}</label>
          <div className="mb-3 flex flex-wrap gap-3">
            {images.map((image, index) => (
              <div key={`${index}-${image.slice(0, 24)}`} className="group relative">
                <img src={image} alt={t('form.photo_alt', { index: index + 1 })} className="h-24 w-24 rounded-lg object-cover" />
                <button
                  type="button"
                  onClick={() => removeImage(index)}
                  aria-label={t('form.remove_photo', { index: index + 1 })}
                  className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-red-500 text-white opacity-0 transition-opacity group-hover:opacity-100"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
            {images.length < 5 && (
              <label className="flex h-24 w-24 cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-gray-300 transition-colors hover:border-maltablue hover:bg-maltablue/5">
                <Plus size={20} className="mb-1 text-gray-400" />
                <span className="text-xs text-gray-500">{t('form.add_photo')}</span>
                <input type="file" accept="image/*" multiple onChange={handleImageChange} className="hidden" />
              </label>
            )}
          </div>
          <p className="text-xs text-gray-500">{t('form.photo_limit')}</p>
        </div>

        <button type="submit" disabled={loading} className="btn-primary w-full py-4 text-lg">
          {loading ? t('form.saving') : isEdit ? t('form.update_listing') : t('form.publish_listing')}
        </button>
      </form>
    </div>
  );
};

export default CreateListing;
