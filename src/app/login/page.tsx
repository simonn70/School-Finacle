import { redirect } from 'next/navigation';
import { currentUser } from '@/server/auth';
import { ActionForm } from '@/components/action-form';
import { Field } from '@/components/ui';
import { loginAction } from '@/app/actions';
import { SchoolBrand } from '@/components/school-brand';
import styles from './login.module.css';
export const dynamic = 'force-dynamic';
export default async function LoginPage() {
  if (await currentUser()) redirect('/');
  return (
    <main className={styles.page}>
      <div className={styles.content}>
        <div className={styles.brand}>
          <SchoolBrand prominent />
        </div>
        <p className={styles.portal}>School finance portal</p>
        <section className={styles.card} aria-labelledby="sign-in-title">
          <header className={styles.heading}>
            <h1 id="sign-in-title">Welcome back</h1>
            <p>Sign in to manage school fees and student records.</p>
          </header>
          <ActionForm action={loginAction} submitLabel="Sign in" className={styles.form}>
            <Field label="Email address">
              <input
                type="email"
                name="email"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="you@school.edu"
                required
                maxLength={150}
              />
            </Field>
            <Field label="Password">
              <input
                type="password"
                name="password"
                autoComplete="current-password"
                placeholder="Enter your password"
                required
                maxLength={200}
              />
            </Field>
          </ActionForm>
        </section>
        <p className={styles.help}>Need access? Contact your school administrator.</p>
      </div>
    </main>
  );
}
