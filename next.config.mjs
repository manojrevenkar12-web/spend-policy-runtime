/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The employee app is React Native; on the web preview it renders through react-native-web.
  webpack: (config) => {
    config.resolve.alias = { ...(config.resolve.alias ?? {}), "react-native$": "react-native-web" };
    config.resolve.extensions = [".web.tsx", ".web.ts", ".web.js", ...config.resolve.extensions];
    return config;
  },
};
export default nextConfig;
