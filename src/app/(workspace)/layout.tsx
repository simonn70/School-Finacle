import { requireUser } from '@/server/auth';
import { schoolContext } from '@/modules/school/queries';
import { Shell } from '@/components/shell';
export const dynamic = 'force-dynamic';
export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const { settings, period, periods } = await schoolContext();
  return (
    <Shell
      user={user}
      schoolName={String(settings.school_name)}
      demo={Boolean(settings.demo)}
      periodId={String(period?.id || '')}
      periods={periods.map((p) => ({ id: p.id, name: String(p.name) }))}
    >
      {children}
    </Shell>
  );
}
