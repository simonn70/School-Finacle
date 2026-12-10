import { SCHOOL_NAME } from '@/lib/school-brand';
import styles from './school-brand.module.css';

export function SchoolBrand({
  name = SCHOOL_NAME,
  prominent = false,
}: {
  name?: string;
  prominent?: boolean;
}) {
  const redeemer = name === SCHOOL_NAME;
  return (
    <span className={`${styles.brand} ${prominent ? styles.prominent : ''}`}>
      {/* The adjacent school name supplies the accessible label. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/redeemer-crest.svg" alt="" width={80} height={92} className={styles.crest} />
      <span className={styles.wordmark}>
        <span className={`${styles.name} ${redeemer ? styles.redeemer : ''}`}>
          {redeemer ? 'Redeemer' : name}
        </span>
        {redeemer && <span className={styles.descriptor}>Preparatory and JSS</span>}
      </span>
    </span>
  );
}
