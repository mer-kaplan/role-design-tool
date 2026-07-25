import { redirect } from 'next/navigation';

/** The proxy sends signed-out users to /login, so this always lands correctly. */
export default function Home() {
  redirect('/dashboard');
}
