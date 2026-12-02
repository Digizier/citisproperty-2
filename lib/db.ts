import { supabase } from './supabase';
import {
  Property,
  Category,
  Subcategory,
  Society,
  HeroBanner,
  Inquiry,
  SiteSettings,
  PropertyFilter,
  CrmInventoryItem,
} from './types';

// Events for cross-component and cross-tab real-time reactivity
export const DB_EVENTS = {
  PROPERTIES_UPDATED: 'citis_properties_updated',
  CATEGORIES_UPDATED: 'citis_categories_updated',
  BANNERS_UPDATED: 'citis_banners_updated',
  SETTINGS_UPDATED: 'citis_settings_updated',
  INQUIRIES_UPDATED: 'citis_inquiries_updated',
  SOCIETIES_UPDATED: 'citis_societies_updated',
  CRM_INVENTORY_UPDATED: 'citis_crm_inventory_updated',
};

const dispatchDbEvent = (eventName: string) => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(eventName));
  }
};

// Strict page size limit of 8 items per page for minimum egress & maximum performance
export const PAGE_SIZE = 8;

// Selective projection strings - NEVER use SELECT *
const PROPERTY_LIST_FIELDS =
  'id, title, slug, purpose, type, category_id, subcategory_id, price, price_prefix, city, location, area_size, area_unit, bedrooms, bathrooms, features, thumbnail_url, youtube_url, map_url, is_featured, is_active, created_at';

const PROPERTY_DETAIL_FIELDS =
  'id, title, slug, purpose, type, category_id, subcategory_id, price, price_prefix, city, location, area_size, area_unit, bedrooms, bathrooms, description, features, thumbnail_url, images, youtube_url, map_url, is_featured, is_active, agent_name, agent_phone, agent_whatsapp, created_at, updated_at';

// Default Fallback Settings
export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  id: 'default',
  site_name: 'Citi property Real Estate',
  tagline: "Pakistan's Most Trusted Luxury Living & Prime Real Estate Dealership",
  phones: '03218653500',
  whatsapp: '923218653500',
  email: 'info@citisproperty.com',
  address: 'Bypass, Samundri Rd, Citi Housing Faisalabad, 38000, Pakistan',
  google_maps_url: 'https://share.google/kqahSEawatNDdQBx8',
  google_review_url: 'https://g.page/r/CQ5mSIOS0vQLEAI/review',
  facebook_url: '',
  admin_pin: 'asif@ciitisproperty.com_123@#',
};

export function sanitizeSiteSettings(s: any): SiteSettings {
  if (!s) return DEFAULT_SITE_SETTINGS;
  const phones = (s.phones || '')
    .split(/[,/]/)
    .map((p: string) => p.trim())
    .filter((p: string) => !p.includes('8658450') && Boolean(p))
    .join(', ');

  const rawWhatsapp = (s.whatsapp || '').toString();
  const whatsapp = rawWhatsapp.includes('8658450') ? '923218653500' : (rawWhatsapp || '923218653500');

  const site_name =
    !s.site_name || s.site_name.includes('Property Bank')
      ? 'Citi property Real Estate'
      : s.site_name;

  const address =
    !s.address || s.address.includes('Property Bank') || s.address.includes('Office 11-AA')
      ? 'Bypass, Samundri Rd, Citi Housing Faisalabad, 38000, Pakistan'
      : s.address;

  const google_maps_url =
    !s.google_maps_url || s.google_maps_url.includes('maps.app.goo.gl')
      ? 'https://share.google/kqahSEawatNDdQBx8'
      : s.google_maps_url;

  return {
    ...s,
    site_name,
    address,
    google_maps_url,
    phones: phones || '03218653500',
    whatsapp,
  };
}

export function sanitizeProperty(p: Property): Property {
  if (!p) return p;
  const agent_phone =
    p.agent_phone && !p.agent_phone.includes('8658450') ? p.agent_phone : '03218653500';
  const agent_whatsapp =
    p.agent_whatsapp && !p.agent_whatsapp.includes('8658450') ? p.agent_whatsapp : '923218653500';
  const agent_name =
    !p.agent_name || p.agent_name.includes('Property Bank')
      ? 'Citi property Real Estate'
      : p.agent_name;
  return {
    ...p,
    agent_name,
    agent_phone,
    agent_whatsapp,
  };
}

/* =========================================================================
   PROPERTIES API
   ========================================================================= */

export async function getProperties(filter: PropertyFilter = {}): Promise<{
  data: Property[];
  total: number;
  page: number;
  totalPages: number;
}> {
  const page = filter.page && filter.page > 0 ? filter.page : 1;
  const limit = filter.limit || PAGE_SIZE;
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  try {
    let query = supabase
      .from('properties')
      .select(PROPERTY_LIST_FIELDS, { count: 'exact' })
      .eq('is_active', true);

    if (filter.purpose) {
      query = query.eq('purpose', filter.purpose);
    }
    if (filter.type) {
      query = query.eq('type', filter.type);
    }
    if (filter.city && filter.city !== 'All Cities') {
      query = query.ilike('city', `%${filter.city}%`);
    }
    if (filter.category_id) {
      query = query.eq('category_id', filter.category_id);
    }
    if (filter.subcategory_id) {
      query = query.eq('subcategory_id', filter.subcategory_id);
    }
    if (filter.minPrice !== undefined && filter.minPrice > 0) {
      query = query.gte('price', filter.minPrice);
    }
    if (filter.maxPrice !== undefined && filter.maxPrice > 0) {
      query = query.lte('price', filter.maxPrice);
    }
    if (filter.bedrooms !== undefined && filter.bedrooms > 0) {
      query = query.gte('bedrooms', filter.bedrooms);
    }
    if (filter.searchQuery && filter.searchQuery.trim()) {
      const q = filter.searchQuery.trim();
      query = query.or(`title.ilike.%${q}%,location.ilike.%${q}%,city.ilike.%${q}%`);
    }
    if (filter.is_featured !== undefined) {
      query = query.eq('is_featured', filter.is_featured);
    }

    // Order by featured first, then newest
    query = query
      .order('is_featured', { ascending: false })
      .order('created_at', { ascending: false })
      .range(from, to);

    const { data, count, error } = await query;

    if (error) throw error;

    const total = count || 0;
    const totalPages = Math.ceil(total / limit) || 1;

    return {
      data: ((data as Property[]) || []).map(sanitizeProperty),
      total,
      page,
      totalPages,
    };
  } catch (err) {
    console.warn('Cloud database fetch failed, checking localStorage cache:', err);
    // LocalStorage fallback
    if (typeof window !== 'undefined') {
      const cached = localStorage.getItem('citis_properties_cache');
      if (cached) {
        let all: Property[] = JSON.parse(cached);
        if (filter.purpose) all = all.filter((p) => p.purpose === filter.purpose);
        if (filter.type) all = all.filter((p) => p.type === filter.type);
        if (filter.city && filter.city !== 'All Cities')
          all = all.filter((p) => p.city.toLowerCase().includes(filter.city!.toLowerCase()));
        if (filter.minPrice !== undefined && filter.minPrice > 0)
          all = all.filter((p) => p.price >= filter.minPrice!);
        if (filter.maxPrice !== undefined && filter.maxPrice > 0)
          all = all.filter((p) => p.price <= filter.maxPrice!);
        if (filter.bedrooms !== undefined && filter.bedrooms > 0)
          all = all.filter((p) => p.bedrooms >= filter.bedrooms!);
        if (filter.is_featured !== undefined)
          all = all.filter((p) => p.is_featured === filter.is_featured);
        if (filter.searchQuery && filter.searchQuery.trim()) {
          const q = filter.searchQuery.trim().toLowerCase();
          all = all.filter(
            (p) =>
              (p.title && p.title.toLowerCase().includes(q)) ||
              (p.location && p.location.toLowerCase().includes(q)) ||
              (p.city && p.city.toLowerCase().includes(q))
          );
        }
        const total = all.length;
        const totalPages = Math.ceil(total / limit) || 1;
        const sliced = all.slice(from, to + 1);
        return { data: sliced, total, page, totalPages };
      }
    }
    return { data: [], total: 0, page: 1, totalPages: 1 };
  }
}

export async function getPropertyBySlug(slug: string): Promise<Property | null> {
  try {
    const { data, error } = await supabase
      .from('properties')
      .select(PROPERTY_DETAIL_FIELDS)
      .eq('slug', slug)
      .maybeSingle();

    if (error) throw error;
    return data ? sanitizeProperty(data as Property) : null;
  } catch (err) {
    console.warn('Property lookup by slug failed:', err);
    return null;
  }
}

export async function getPropertyById(id: string): Promise<Property | null> {
  try {
    const { data, error } = await supabase
      .from('properties')
      .select(PROPERTY_DETAIL_FIELDS)
      .eq('id', id)
      .maybeSingle();

    if (error) throw error;
    return data ? sanitizeProperty(data as Property) : null;
  } catch (err) {
    console.warn('Property lookup by ID failed:', err);
    return null;
  }
}

export async function adminGetAllProperties(): Promise<Property[]> {
  try {
    const { data, error } = await supabase
      .from('properties')
      .select(PROPERTY_DETAIL_FIELDS)
      .order('created_at', { ascending: false });

    if (error) throw error;
    const cleanProps = ((data as Property[]) || []).map(sanitizeProperty);
    if (typeof window !== 'undefined' && data) {
      localStorage.setItem('citis_properties_cache', JSON.stringify(cleanProps));
    }
    return cleanProps;
  } catch (err) {
    console.warn('Admin properties fetch error, falling back to local cache:', err);
    if (typeof window !== 'undefined') {
      const cached = localStorage.getItem('citis_properties_cache');
      if (cached) {
        try {
          return (JSON.parse(cached) as Property[]).map(sanitizeProperty);
        } catch {}
      }
    }
    return [];
  }
}

export async function adminSaveProperty(property: Partial<Property>): Promise<Property> {
  const isNew = !property.id;
  const id = property.id || `prop-${Date.now()}`;
  const slug =
    property.slug ||
    (property.title
      ? `${property.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')}-${Date.now().toString().slice(-4)}`
      : id);

  const payload: Property = {
    id,
    title: property.title || 'Untitled Property',
    slug,
    purpose: property.purpose || 'buy',
    type: property.type || 'Homes',
    category_id: property.category_id || 'cat-homes',
    subcategory_id: property.subcategory_id || '',
    price: Number(property.price) || 0,
    price_prefix: property.price_prefix || 'PKR',
    city: property.city || 'Faisalabad',
    location: property.location || 'Citi Housing, Faisalabad',
    area_size: Number(property.area_size) || 5,
    area_unit: property.area_unit || 'Marla',
    bedrooms: Number(property.bedrooms) || 0,
    bathrooms: Number(property.bathrooms) || 0,
    description: property.description || '',
    features: property.features || [],
    thumbnail_url: property.thumbnail_url || 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?q=80&w=800&auto=format&fit=crop',
    images: property.images && property.images.length > 0 ? property.images : [property.thumbnail_url || ''],
    youtube_url: property.youtube_url || '',
    map_url: property.map_url || '',
    is_featured: property.is_featured ?? false,
    is_active: property.is_active ?? true,
    agent_name: property.agent_name || 'Citi property Real Estate',
    agent_phone: property.agent_phone || '03218653500',
    agent_whatsapp: property.agent_whatsapp || '923218653500',
    updated_at: new Date().toISOString(),
    ...(isNew ? { created_at: new Date().toISOString() } : {}),
  };

  try {
    const { data, error } = await supabase
      .from('properties')
      .upsert(payload)
      .select()
      .single();

    if (error) throw error;

    // Update local cache & dispatch event
    if (typeof window !== 'undefined') {
      const cached = localStorage.getItem('citis_properties_cache');
      let list: Property[] = cached ? JSON.parse(cached) : [];
      list = list.filter((p) => p.id !== id);
      list.unshift(data as Property);
      localStorage.setItem('citis_properties_cache', JSON.stringify(list));
      dispatchDbEvent(DB_EVENTS.PROPERTIES_UPDATED);
    }

    return (data as Property) || payload;
  } catch (err) {
    console.error('Save property failed, saving to local cache:', err);
    if (typeof window !== 'undefined') {
      const cached = localStorage.getItem('citis_properties_cache');
      let list: Property[] = cached ? JSON.parse(cached) : [];
      list = list.filter((p) => p.id !== id);
      list.unshift(payload);
      localStorage.setItem('citis_properties_cache', JSON.stringify(list));
      dispatchDbEvent(DB_EVENTS.PROPERTIES_UPDATED);
    }
    return payload;
  }
}

export function extractStoragePath(url?: string, bucketName?: string): string | null {
  if (!url || typeof url !== 'string') return null;
  const bucket = bucketName || 'property-images';
  const marker = `/storage/v1/object/public/${bucket}/`;
  const idx = url.indexOf(marker);
  if (idx !== -1) {
    return decodeURIComponent(url.substring(idx + marker.length));
  }
  if (!url.startsWith('http') && !url.startsWith('/') && url.includes('.')) {
    return url;
  }
  return null;
}

export async function getDistinctPropertyFilterOptions(): Promise<{
  cities: string[];
  types: string[];
  units: string[];
}> {
  const defaultCities = ['Faisalabad', 'Gujranwala', 'Sialkot', 'Jhelum', 'Lahore', 'Islamabad'];
  const defaultTypes = ['Homes', 'Plots', 'Commercial', 'Flats'];
  const defaultUnits = ['Marla', 'Kanal', 'Sq. Ft', 'Sq. Yd', 'Acre'];

  try {
    const { data, error } = await supabase
      .from('properties')
      .select('city, type, area_unit');

    if (error || !data) {
      return { cities: defaultCities, types: defaultTypes, units: defaultUnits };
    }

    const citySet = new Set<string>(defaultCities);
    const typeSet = new Set<string>(defaultTypes);
    const unitSet = new Set<string>(defaultUnits);

    data.forEach((p) => {
      if (p.city && p.city.trim()) citySet.add(p.city.trim());
      if (p.type && p.type.trim()) typeSet.add(p.type.trim());
      if (p.area_unit && p.area_unit.trim()) unitSet.add(p.area_unit.trim());
    });

    return {
      cities: Array.from(citySet),
      types: Array.from(typeSet),
      units: Array.from(unitSet),
    };
  } catch (err) {
    return { cities: defaultCities, types: defaultTypes, units: defaultUnits };
  }
}

export async function adminDeleteProperty(id: string): Promise<boolean> {
  try {
    // 1. Fetch property to identify storage files for complete cleanup
    const { data: prop } = await supabase
      .from('properties')
      .select('thumbnail_url, images')
      .eq('id', id)
      .single();

    // 2. Delete database record
    const { error } = await supabase.from('properties').delete().eq('id', id);
    if (error) throw error;

    // 3. Delete binary photos from storage bucket (no trash left behind)
    if (prop) {
      const filesToRemove: string[] = [];
      const allUrls = [
        prop.thumbnail_url,
        ...(Array.isArray(prop.images) ? prop.images : []),
      ].filter(Boolean);

      allUrls.forEach((url) => {
        const path = extractStoragePath(url, 'property-images');
        if (path && !filesToRemove.includes(path)) {
          filesToRemove.push(path);
        }
      });

      if (filesToRemove.length > 0) {
        try {
          await supabase.storage.from('property-images').remove(filesToRemove);
        } catch (storageErr) {
          console.warn('Storage image cleanup warning:', storageErr);
        }
      }
    }

    if (typeof window !== 'undefined') {
      const cached = localStorage.getItem('citis_properties_cache');
      if (cached) {
        let list: Property[] = JSON.parse(cached);
        list = list.filter((p) => p.id !== id);
        localStorage.setItem('citis_properties_cache', JSON.stringify(list));
      }
      dispatchDbEvent(DB_EVENTS.PROPERTIES_UPDATED);
    }
    return true;
  } catch (err) {
    console.error('Delete property failed:', err);
    if (typeof window !== 'undefined') {
      const cached = localStorage.getItem('citis_properties_cache');
      if (cached) {
        let list: Property[] = JSON.parse(cached);
        list = list.filter((p) => p.id !== id);
        localStorage.setItem('citis_properties_cache', JSON.stringify(list));
      }
      dispatchDbEvent(DB_EVENTS.PROPERTIES_UPDATED);
    }
    return true;
  }
}

/* =========================================================================
   CATEGORIES & SUBCATEGORIES API
   ========================================================================= */

export async function getCategories(): Promise<Category[]> {
  try {
    const { data, error } = await supabase
      .from('categories')
      .select('id, name, slug, icon, sort_order')
      .order('sort_order', { ascending: true });

    if (error) throw error;
    if (typeof window !== 'undefined' && data) {
      localStorage.setItem('citis_categories_cache', JSON.stringify(data));
    }
    return (data as Category[]) || [];
  } catch (err) {
    console.warn('Fetch categories error, using cache:', err);
    if (typeof window !== 'undefined') {
      const cached = localStorage.getItem('citis_categories_cache');
      if (cached) return JSON.parse(cached);
    }
    return [];
  }
}

export async function getSubcategories(categoryId?: string): Promise<Subcategory[]> {
  try {
    let query = supabase
      .from('subcategories')
      .select('id, category_id, name, slug, sort_order')
      .order('sort_order', { ascending: true });

    if (categoryId) {
      query = query.eq('category_id', categoryId);
    }

    const { data, error } = await query;
    if (error) throw error;
    return (data as Subcategory[]) || [];
  } catch (err) {
    console.warn('Fetch subcategories error:', err);
    return [];
  }
}

export async function adminSaveCategory(category: Partial<Category>): Promise<Category> {
  const id = category.id || `cat-${Date.now()}`;
  const slug =
    category.slug ||
    (category.name
      ? category.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
      : id);

  const payload: Category = {
    id,
    name: category.name || 'New Category',
    slug,
    icon: category.icon || 'Folder',
    sort_order: category.sort_order || 0,
    created_at: new Date().toISOString(),
  };

  try {
    const { data, error } = await supabase.from('categories').upsert(payload).select().single();
    if (error) throw error;
    dispatchDbEvent(DB_EVENTS.CATEGORIES_UPDATED);
    return (data as Category) || payload;
  } catch (err) {
    console.error('Error saving category:', err);
    dispatchDbEvent(DB_EVENTS.CATEGORIES_UPDATED);
    return payload;
  }
}

export async function adminDeleteCategory(id: string): Promise<boolean> {
  try {
    const { error } = await supabase.from('categories').delete().eq('id', id);
    if (error) throw error;
    dispatchDbEvent(DB_EVENTS.CATEGORIES_UPDATED);
    return true;
  } catch (err) {
    console.error('Delete category error:', err);
    dispatchDbEvent(DB_EVENTS.CATEGORIES_UPDATED);
    return false;
  }
}

export async function adminSaveSubcategory(sub: Partial<Subcategory>): Promise<Subcategory> {
  const id = sub.id || `sub-${Date.now()}`;
  const slug =
    sub.slug ||
    (sub.name ? sub.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') : id);

  const payload: Subcategory = {
    id,
    category_id: sub.category_id || '',
    name: sub.name || 'New Subcategory',
    slug,
    sort_order: sub.sort_order || 0,
    created_at: new Date().toISOString(),
  };

  try {
    const { data, error } = await supabase.from('subcategories').upsert(payload).select().single();
    if (error) throw error;
    dispatchDbEvent(DB_EVENTS.CATEGORIES_UPDATED);
    return (data as Subcategory) || payload;
  } catch (err) {
    console.error('Error saving subcategory:', err);
    dispatchDbEvent(DB_EVENTS.CATEGORIES_UPDATED);
    return payload;
  }
}

export async function adminDeleteSubcategory(id: string): Promise<boolean> {
  try {
    const { error } = await supabase.from('subcategories').delete().eq('id', id);
    if (error) throw error;
    dispatchDbEvent(DB_EVENTS.CATEGORIES_UPDATED);
    return true;
  } catch (err) {
    console.error('Delete subcategory error:', err);
    dispatchDbEvent(DB_EVENTS.CATEGORIES_UPDATED);
    return false;
  }
}

/* =========================================================================
   HERO BANNERS API
   ========================================================================= */

export async function getHeroBanners(): Promise<HeroBanner[]> {
  try {
    const { data, error } = await supabase
      .from('hero_banners')
      .select('id, title, subtitle, badge, image_url, mobile_image_url, link_url, is_active, sort_order')
      .eq('is_active', true)
      .order('sort_order', { ascending: true });

    if (error) throw error;
    if (typeof window !== 'undefined' && data) {
      localStorage.setItem('citis_banners_cache', JSON.stringify(data));
    }
    return (data as HeroBanner[]) || [];
  } catch (err) {
    console.warn('Fetch hero banners error, using cache:', err);
    if (typeof window !== 'undefined') {
      const cached = localStorage.getItem('citis_banners_cache');
      if (cached) return JSON.parse(cached);
    }
    return [];
  }
}

export async function adminGetAllBanners(): Promise<HeroBanner[]> {
  try {
    const { data, error } = await supabase
      .from('hero_banners')
      .select('*')
      .order('sort_order', { ascending: true });

    if (error) throw error;
    return (data as HeroBanner[]) || [];
  } catch (err) {
    console.warn('Admin fetch banners error:', err);
    return [];
  }
}

export async function adminSaveBanner(banner: Partial<HeroBanner>): Promise<HeroBanner> {
  const id = banner.id || `banner-${Date.now()}`;
  const payload: HeroBanner = {
    id,
    title: banner.title || 'Special Announcement',
    subtitle: banner.subtitle || '',
    badge: banner.badge || '',
    image_url: banner.image_url || '',
    mobile_image_url: banner.mobile_image_url || banner.image_url || '',
    link_url: banner.link_url || '/',
    is_active: banner.is_active ?? true,
    sort_order: banner.sort_order || 0,
    created_at: new Date().toISOString(),
  };

  try {
    const { data, error } = await supabase.from('hero_banners').upsert(payload).select().single();
    if (error) throw error;
    dispatchDbEvent(DB_EVENTS.BANNERS_UPDATED);
    return (data as HeroBanner) || payload;
  } catch (err) {
    console.error('Error saving banner:', err);
    dispatchDbEvent(DB_EVENTS.BANNERS_UPDATED);
    return payload;
  }
}

export async function adminDeleteBanner(id: string): Promise<boolean> {
  try {
    const { error } = await supabase.from('hero_banners').delete().eq('id', id);
    if (error) throw error;
    dispatchDbEvent(DB_EVENTS.BANNERS_UPDATED);
    return true;
  } catch (err) {
    console.error('Delete banner error:', err);
    dispatchDbEvent(DB_EVENTS.BANNERS_UPDATED);
    return false;
  }
}

/* =========================================================================
   SITE SETTINGS API
   ========================================================================= */

export async function getSiteSettings(): Promise<SiteSettings> {
  try {
    const { data, error } = await supabase
      .from('site_settings')
      .select('*')
      .eq('id', 'default')
      .single();

    if (error) throw error;
    const cleanSettings = sanitizeSiteSettings(data);
    if (typeof window !== 'undefined') {
      localStorage.setItem('citis_settings_cache', JSON.stringify(cleanSettings));
    }
    return cleanSettings;
  } catch (err) {
    console.warn('Fetch site settings error, using fallback:', err);
    if (typeof window !== 'undefined') {
      const cached = localStorage.getItem('citis_settings_cache');
      if (cached) {
        try {
          return sanitizeSiteSettings(JSON.parse(cached));
        } catch {}
      }
    }
    return DEFAULT_SITE_SETTINGS;
  }
}

export async function adminSaveSiteSettings(
  settings: Partial<SiteSettings>
): Promise<SiteSettings> {
  const payload: SiteSettings = {
    ...DEFAULT_SITE_SETTINGS,
    ...settings,
    id: 'default',
    updated_at: new Date().toISOString(),
  };

  try {
    const { data, error } = await supabase
      .from('site_settings')
      .upsert(payload)
      .select()
      .single();

    if (error) throw error;
    if (typeof window !== 'undefined') {
      localStorage.setItem('citis_settings_cache', JSON.stringify(data));
      dispatchDbEvent(DB_EVENTS.SETTINGS_UPDATED);
    }
    return (data as SiteSettings) || payload;
  } catch (err) {
    console.error('Save site settings error:', err);
    if (typeof window !== 'undefined') {
      localStorage.setItem('citis_settings_cache', JSON.stringify(payload));
      dispatchDbEvent(DB_EVENTS.SETTINGS_UPDATED);
    }
    return payload;
  }
}

/* =========================================================================
   INQUIRIES / LEADS API
   ========================================================================= */

export async function triggerLeadEmailNotification(inquiry: Partial<Inquiry>): Promise<{ ok: boolean; error?: string }> {
  if (typeof window === 'undefined') return { ok: false, error: 'Server context' };
  try {
    const res = await fetch('/api/send-lead-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(inquiry),
      keepalive: true,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      console.warn('Lead email notification response:', res.status, text);
      return { ok: false, error: text || `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err: any) {
    console.warn('Lead email notification skipped:', err?.message || err);
    return { ok: false, error: err?.message || 'Network error' };
  }
}

export async function submitInquiry(inquiry: Partial<Inquiry>): Promise<Inquiry> {
  const id = `inq-${Date.now()}`;
  const payload: Inquiry = {
    id,
    name: inquiry.name || 'Anonymous',
    phone: inquiry.phone || '',
    email: inquiry.email || '',
    message: inquiry.message || '',
    property_id: inquiry.property_id || '',
    property_title: inquiry.property_title || '',
    status: (inquiry.status as any) || 'New',
    type: inquiry.type || 'Direct Inquiry',
    listing_data: inquiry.listing_data || undefined,
    crm_stage: inquiry.crm_stage || 'New',
    follow_up_date: inquiry.follow_up_date || '',
    budget: inquiry.budget || '',
    preferred_block: inquiry.preferred_block || '',
    preferred_size: inquiry.preferred_size || '',
    crm_notes: inquiry.crm_notes || '',
    created_at: new Date().toISOString(),
  };

  try {
    const { data, error } = await supabase.from('inquiries').insert(payload).select().single();
    if (error) throw error;
    const saved = (data as Inquiry) || payload;
    // Trigger instant Resend email alert to citiproperty90@gmail.com (non-blocking if email fails)
    await triggerLeadEmailNotification(saved);
    dispatchDbEvent(DB_EVENTS.INQUIRIES_UPDATED);
    return saved;
  } catch (err) {
    console.error('Submit inquiry error:', err);
    await triggerLeadEmailNotification(payload);
    dispatchDbEvent(DB_EVENTS.INQUIRIES_UPDATED);
    return payload;
  }
}

export async function getInquiries(): Promise<Inquiry[]> {
  try {
    const { data, error } = await supabase
      .from('inquiries')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data as Inquiry[]) || [];
  } catch (err) {
    console.warn('Get inquiries error:', err);
    return [];
  }
}

export async function adminUpdateInquiryStatus(
  id: string,
  status: string
): Promise<boolean> {
  try {
    const { error } = await supabase.from('inquiries').update({ status }).eq('id', id);
    if (error) throw error;
    dispatchDbEvent(DB_EVENTS.INQUIRIES_UPDATED);
    return true;
  } catch (err) {
    console.error('Update inquiry status error:', err);
    return false;
  }
}

export async function adminDeleteInquiry(id: string): Promise<boolean> {
  try {
    // 1. Fetch inquiry to clean up any submitted listing images from storage
    const { data: inq } = await supabase
      .from('inquiries')
      .select('*')
      .eq('id', id)
      .single();

    if (inq?.listing_data) {
      const d = inq.listing_data;
      const filesToRemove: string[] = [];
      const allUrls = [
        d.thumbnail_url,
        ...(Array.isArray(d.images) ? d.images : []),
      ].filter(Boolean);

      allUrls.forEach((url: string) => {
        const path = extractStoragePath(url, 'property-images');
        if (path && !filesToRemove.includes(path)) {
          filesToRemove.push(path);
        }
      });

      if (filesToRemove.length > 0) {
        try {
          await supabase.storage.from('property-images').remove(filesToRemove);
        } catch (storageErr) {
          console.warn('Inquiry images cleanup warning:', storageErr);
        }
      }
    }

    // 2. Delete inquiry row from database
    const { error } = await supabase.from('inquiries').delete().eq('id', id);
    if (error) throw error;

    dispatchDbEvent(DB_EVENTS.INQUIRIES_UPDATED);
    return true;
  } catch (err) {
    console.error('Delete inquiry error:', err);
    throw err;
  }
}

export async function adminClearAllInquiries(): Promise<boolean> {
  try {
    // 1. Fetch all inquiries to clean up all uploaded listing photos
    const { data: allInquiries } = await supabase.from('inquiries').select('*');

    if (allInquiries && allInquiries.length > 0) {
      const allFilesToRemove: string[] = [];
      allInquiries.forEach((inq) => {
        const d = inq.listing_data;
        if (d) {
          const allUrls = [
            d.thumbnail_url,
            ...(Array.isArray(d.images) ? d.images : []),
          ].filter(Boolean);

          allUrls.forEach((url: string) => {
            const path = extractStoragePath(url, 'property-images');
            if (path && !allFilesToRemove.includes(path)) {
              allFilesToRemove.push(path);
            }
          });
        }
      });

      if (allFilesToRemove.length > 0) {
        try {
          await supabase.storage.from('property-images').remove(allFilesToRemove);
        } catch (storageErr) {
          console.warn('Batch inquiry images cleanup warning:', storageErr);
        }
      }
    }

    // 2. Delete all records from inquiries table
    const { error } = await supabase.from('inquiries').delete().not('id', 'is', null);
    if (error) throw error;

    dispatchDbEvent(DB_EVENTS.INQUIRIES_UPDATED);
    return true;
  } catch (err) {
    console.error('Clear all inquiries error:', err);
    throw err;
  }
}

/* =========================================================================
   SOCIETIES & MASTER PLAN MAPS API
   ========================================================================= */

export const DEFAULT_SOCIETIES: Society[] = [
  {
    id: '0e39c94d-0cf5-4886-a186-64413c964b81',
    name: 'Citi Housing (Phase II) Samundri Road',
    slug: 'citi-housing-phase-ii-samundri-road',
    city: 'Faisalabad',
    location: 'Samundri Road, Faisalabad',
    description:
      'Citi Housing Faisalabad offers a gold standard lifestyle with wide road networks, underground utilities, magnificent themed entrance, Glow Park, central masjid, and gated armed security.',
    image_url: '/maps/citi-housing-master-plan-hd.webp',
    master_plan_pdf_url: '/maps/citi-housing-master-plan.pdf',
    master_plan_image_url: '/maps/citi-housing-master-plan-hd.webp',
    is_featured: true,
    is_active: true,
  },
];

export async function getSocieties(onlyActive = true): Promise<Society[]> {
  try {
    let query = supabase
      .from('societies')
      .select(
        'id, name, slug, city, location, description, image_url, master_plan_pdf_url, master_plan_image_url, is_featured, is_active, created_at'
      )
      .order('is_featured', { ascending: false });

    if (onlyActive) {
      query = query.eq('is_active', true);
    }

    const { data, error } = await query;
    if (error || !data || data.length === 0) {
      return DEFAULT_SOCIETIES;
    }
    return data as Society[];
  } catch (err) {
    console.warn('Fetch societies error, using fallback:', err);
    return DEFAULT_SOCIETIES;
  }
}

export async function adminSaveSociety(
  society: Partial<Society>
): Promise<{ success: boolean; data?: any; error?: string }> {
  try {
    const payload: any = {};
    const allowed = [
      'name',
      'slug',
      'city',
      'location',
      'description',
      'image_url',
      'master_plan_pdf_url',
      'master_plan_image_url',
      'is_featured',
      'is_active',
    ];
    for (const key of allowed) {
      if ((society as any)[key] !== undefined) {
        payload[key] = (society as any)[key];
      }
    }
    if (!payload.slug && payload.name) {
      payload.slug = payload.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
    }

    if (society.id) {
      const { data, error } = await supabase
        .from('societies')
        .update(payload)
        .eq('id', society.id)
        .select()
        .single();
      if (error) throw error;
      dispatchDbEvent(DB_EVENTS.SOCIETIES_UPDATED);
      return { success: true, data };
    } else {
      const { data, error } = await supabase
        .from('societies')
        .insert([payload])
        .select()
        .single();
      if (error) throw error;
      dispatchDbEvent(DB_EVENTS.SOCIETIES_UPDATED);
      return { success: true, data };
    }
  } catch (err: any) {
    console.error('adminSaveSociety error:', err);
    throw new Error(err.message || 'Failed to save society');
  }
}

export async function adminDeleteSociety(id: string): Promise<boolean> {
  try {
    // 1. Fetch society record to identify PDF and image storage files
    const { data: soc } = await supabase
      .from('societies')
      .select('master_plan_pdf_url, master_plan_image_url, image_url')
      .eq('id', id)
      .single();

    // 2. Delete database record
    const { error } = await supabase.from('societies').delete().eq('id', id);
    if (error) throw error;

    // 3. Remove PDF file from master-plans bucket (no trash left behind)
    if (soc) {
      const pdfPath = extractStoragePath(soc.master_plan_pdf_url, 'master-plans');
      if (pdfPath) {
        try {
          await supabase.storage.from('master-plans').remove([pdfPath]);
        } catch (pdfErr) {
          console.warn('PDF storage cleanup warning:', pdfErr);
        }
      }

      // Remove blueprint thumbnail from property-images bucket
      const imgPaths = [
        extractStoragePath(soc.master_plan_image_url, 'property-images'),
        extractStoragePath(soc.image_url, 'property-images'),
      ].filter(Boolean) as string[];

      if (imgPaths.length > 0) {
        try {
          await supabase.storage.from('property-images').remove(imgPaths);
        } catch (imgErr) {
          console.warn('Society image storage cleanup warning:', imgErr);
        }
      }
    }

    dispatchDbEvent(DB_EVENTS.SOCIETIES_UPDATED);
    return true;
  } catch (err: any) {
    console.error('adminDeleteSociety error:', err);
    throw new Error(err.message || 'Failed to delete society');
  }
}

/* =========================================================================
   CRM INVENTORY & LEAD PIPELINE API
   ========================================================================= */

export async function adminUpdateInquiryCrm(
  id: string,
  updates: Partial<Pick<Inquiry, 'status' | 'crm_stage' | 'follow_up_date' | 'budget' | 'preferred_block' | 'preferred_size' | 'crm_notes'>>
): Promise<boolean> {
  try {
    const { error } = await supabase.from('inquiries').update(updates).eq('id', id);
    if (error) throw error;
    dispatchDbEvent(DB_EVENTS.INQUIRIES_UPDATED);
    return true;
  } catch (err) {
    console.error('adminUpdateInquiryCrm error:', err);
    return false;
  }
}

export async function getCrmInventory(): Promise<CrmInventoryItem[]> {
  try {
    const { data, error } = await supabase
      .from('crm_inventory')
      .select('*')
      .order('updated_at', { ascending: false });

    if (error) throw error;
    return (data as CrmInventoryItem[]) || [];
  } catch (err) {
    console.warn('getCrmInventory error:', err);
    return [];
  }
}

export async function adminSaveCrmInventoryItem(
  item: Partial<CrmInventoryItem>
): Promise<CrmInventoryItem> {
  const isEdit = Boolean(item.id);
  const id = item.id || `inv-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const sizeVal = Number(item.size_value) || 5;
  const demand = Number(item.demand_price) || 0;
  const computedRate =
    item.rate_per_marla && Number(item.rate_per_marla) > 0
      ? Number(item.rate_per_marla)
      : demand > 0 && sizeVal > 0 && (item.size_unit || 'Marla') === 'Marla'
      ? Math.round(demand / sizeVal)
      : 0;

  const payload: CrmInventoryItem = {
    id,
    plot_number: (item.plot_number || '').trim(),
    block: (item.block || 'A Block').trim(),
    society_phase: (item.society_phase || 'Citi Housing Samundri Road').trim(),
    category: item.category || 'Residential Plot',
    size_value: sizeVal,
    size_unit: item.size_unit || 'Marla',
    road_width: (item.road_width || '').trim(),
    plot_features: (item.plot_features || '').trim(),
    demand_price: demand,
    rate_per_marla: computedRate,
    owner_name: (item.owner_name || '').trim(),
    owner_phone: (item.owner_phone || '').trim(),
    deal_type: item.deal_type || 'Direct Owner',
    status: item.status || 'Available',
    notes: (item.notes || '').trim(),
    linked_property_id: item.linked_property_id || '',
    updated_at: new Date().toISOString(),
    ...(isEdit ? {} : { created_at: new Date().toISOString() }),
  };

  const { data, error } = await supabase
    .from('crm_inventory')
    .upsert(payload)
    .select()
    .single();

  if (error) throw error;
  dispatchDbEvent(DB_EVENTS.CRM_INVENTORY_UPDATED);
  return (data as CrmInventoryItem) || payload;
}

export async function adminUpdateCrmInventoryStatus(
  id: string,
  status: CrmInventoryItem['status']
): Promise<boolean> {
  try {
    const { error } = await supabase
      .from('crm_inventory')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) throw error;
    dispatchDbEvent(DB_EVENTS.CRM_INVENTORY_UPDATED);
    return true;
  } catch (err) {
    console.error('adminUpdateCrmInventoryStatus error:', err);
    return false;
  }
}

export async function adminDeleteCrmInventoryItem(id: string): Promise<boolean> {
  const { error } = await supabase.from('crm_inventory').delete().eq('id', id);
  if (error) throw error;
  dispatchDbEvent(DB_EVENTS.CRM_INVENTORY_UPDATED);
  return true;
}

export async function adminBulkInsertCrmInventory(
  items: Partial<CrmInventoryItem>[]
): Promise<number> {
  const now = new Date().toISOString();
  const rows = items.map((item, idx) => {
    const sizeVal = Number(item.size_value) || 5;
    const demand = Number(item.demand_price) || 0;
    const computedRate =
      demand > 0 && sizeVal > 0 && (item.size_unit || 'Marla') === 'Marla'
        ? Math.round(demand / sizeVal)
        : 0;
    return {
      id: `inv-${Date.now()}-${idx}-${Math.floor(Math.random() * 1000)}`,
      plot_number: (item.plot_number || '').trim(),
      block: (item.block || 'A Block').trim(),
      society_phase: (item.society_phase || 'Citi Housing Samundri Road').trim(),
      category: item.category || 'Residential Plot',
      size_value: sizeVal,
      size_unit: item.size_unit || 'Marla',
      road_width: (item.road_width || '').trim(),
      plot_features: (item.plot_features || '').trim(),
      demand_price: demand,
      rate_per_marla: computedRate,
      owner_name: (item.owner_name || '').trim(),
      owner_phone: (item.owner_phone || '').trim(),
      deal_type: item.deal_type || 'Direct Owner',
      status: item.status || 'Available',
      notes: (item.notes || '').trim(),
      linked_property_id: item.linked_property_id || '',
      created_at: now,
      updated_at: now,
    };
  });

  const { error } = await supabase.from('crm_inventory').insert(rows);
  if (error) throw error;
  dispatchDbEvent(DB_EVENTS.CRM_INVENTORY_UPDATED);
  return rows.length;
}
