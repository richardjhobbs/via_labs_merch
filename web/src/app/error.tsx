'use client';
// Any page outside the workspace that fails (landing, sign-in, console, support desk) shows the upgrade screen.
import { useRouter } from 'next/navigation';
import { Upgrading } from '@/components/upgrading';

export default function RootError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const router = useRouter();
  return <Upgrading full error={error} retry={() => { router.refresh(); reset(); }} />;
}
