'use client';
import NextLink from 'next/link';
import { createContext, useContext, type ComponentProps } from 'react';
import { withPeriod } from '@/lib/period';
export const SelectedPeriod = createContext('');
export function PeriodLink({ href, ...props }: ComponentProps<typeof NextLink>) {
  const periodId = useContext(SelectedPeriod);
  return (
    <NextLink {...props} href={typeof href === 'string' ? withPeriod(href, periodId) : href} />
  );
}
