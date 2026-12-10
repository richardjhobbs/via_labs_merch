'use client';
// A page that fails inside the workspace shows the upgrade screen in the shell (components/upgrading.tsx), which
// tries again by itself, instead of a server error.
import { useRouter } from 'next/navigation';
import { Upgrading } from '@/components/upgrading';

export default function WorkspaceError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const router = useRouter();
  return <Upgrading error={error} retry={() => { router.refresh(); reset(); }} />;
}
