import type { NextConfig } from "next";

// Browser-public V3 defaults for Vercel production only. Never mix projects.
const useProductionDefaults = process.env.VERCEL_ENV === 'production'
  && !process.env.NEXT_PUBLIC_V3_SUPABASE_URL
  && !process.env.NEXT_PUBLIC_V3_SUPABASE_PUBLISHABLE_KEY;

const nextConfig: NextConfig = {
  async redirects() {
    return [{source:'/', destination:'/v3', permanent:false}];
  },
  env: useProductionDefaults ? {
    NEXT_PUBLIC_V3_SUPABASE_URL: 'https://qtaebgirghclqkfqnpea.supabase.co',
    NEXT_PUBLIC_V3_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_BwRZ1PQbqGNxh_UXa0XIzw_YkdMH9ZX',
  } : {},
};

export default nextConfig;
