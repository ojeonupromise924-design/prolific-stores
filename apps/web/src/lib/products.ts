
import { api, ApiError } from './api';
import type {
  ProductListResponse,
  StorefrontProduct,
} from './types';

export interface ProductQuery {
  featured?: boolean;
  sort?: 'newest' | 'oldest' | 'price-asc' | 'price-desc';
  limit?: number;
  page?: number;
  category?: string;
  search?: string;
  minPrice?: number;
  maxPrice?: number;
}

export interface ProductVariantOption {
  id: string;
  name: string;
  sku: string;
  price: number;
  comparePrice: number | null;
  stock: number;
  isDefault: boolean;
  isActive: boolean;
}

export async function fetchProducts(
  params: ProductQuery = {},
): Promise<ProductListResponse> {
  const searchParams = new URLSearchParams();

  if (params.featured !== undefined) {
    searchParams.set('featured', String(params.featured));
  }

  if (params.page !== undefined) {
    searchParams.set('page', String(params.page));
  }

  if (params.limit !== undefined) {
    searchParams.set('limit', String(params.limit));
  }

  if (params.category) {
    searchParams.set('category', params.category);
  }

  if (params.search) {
    searchParams.set('search', params.search);
  }

  if (params.sort) {
    searchParams.set('sort', params.sort);
  }

  if (params.minPrice !== undefined) {
    searchParams.set('minPrice', String(params.minPrice));
  }

  if (params.maxPrice !== undefined) {
    searchParams.set('maxPrice', String(params.maxPrice));
  }

  const query = searchParams.toString();

  return api.get<ProductListResponse>(
    `/products${query ? `?${query}` : ''}`,
  );
}

export async function fetchProduct(
  slug: string,
): Promise<StorefrontProduct | null> {
  try {
    return await api.get<StorefrontProduct>(
      `/products/${encodeURIComponent(slug)}`,
    );
  } catch (error) {
    if (error instanceof ApiError && error.statusCode === 404) {
      return null;
    }

    throw error;
  }
}

export async function fetchProductVariants(
  productId: string,
): Promise<ProductVariantOption[]> {
  try {
    return await api.get<ProductVariantOption[]>(
      `/product-variants/product/${encodeURIComponent(productId)}`,
    );
  } catch (error) {
    if (error instanceof ApiError && error.statusCode === 404) {
      return [];
    }

    throw error;
  }
}

// Re-export legacy names for backward compatibility with Web components
// that import getProducts, getProductVariants, getProductBySlug.
export const getProducts = fetchProducts;
export const getProductVariants = fetchProductVariants;

/** Fetches a single product by slug via the API. */
export async function getProductBySlug(slug: string): Promise<StorefrontProduct | null> {
  try {
    return await fetchProduct(slug);
  } catch (error) {
    if (error instanceof ApiError && error.statusCode === 404) {
      return null;
    }
    throw error;
  }
}