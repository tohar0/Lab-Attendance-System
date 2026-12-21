import UpdateNotice from './UpdateNotice';
import {release} from './release';
import type { Metadata, Viewport } from 'next';
import { InstallProvider } from './Install';

export const metadata: Metadata = {
  title: 'LAS | 研究室在室管理',
  description: 'SRLの入退室を記録し、在室メンバーを確認できます。',
  manifest: '/las/manifest.webmanifest',
  icons: { icon: '/las/icon-192.png', apple: '/las/icon-180.png' },
  appleWebApp: { capable: true, title: 'LAS', statusBarStyle: 'default' },
};
export const viewport: Viewport = { themeColor: '#003b32' };

export default function Layout({children}:{children:React.ReactNode}) {
  return <InstallProvider><UpdateNotice current={release.version}/>{children}</InstallProvider>;
}
