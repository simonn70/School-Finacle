import type { Metadata } from 'next';
import { SCHOOL_NAME } from '@/lib/school-brand';
import '@fontsource-variable/outfit';
import './globals.css';
export const metadata: Metadata = {
  title: { default: `${SCHOOL_NAME} · School Finance`, template: `%s · ${SCHOOL_NAME}` },
  description: `The school finance workspace for ${SCHOOL_NAME}. Student records, fee billing, payments and reporting.`,
  icons: { icon: { url: '/redeemer-crest.svg', type: 'image/svg+xml' } },
  robots: { index: false, follow: false },
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
