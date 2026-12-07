import type { Metadata } from 'next';
import '@fontsource-variable/outfit';
import './globals.css';
export const metadata: Metadata = {
  title: { default: 'SchoolLedger · School Finance', template: '%s · SchoolLedger' },
  description: 'Student records, school fee billing, payment tracking and financial reporting.',
  robots: { index: false, follow: false },
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
