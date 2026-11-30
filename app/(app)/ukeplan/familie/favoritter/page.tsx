import { redirect } from 'next/navigation';

// Moved to /familien/favoritter.
export default function Moved() {
  redirect('/familien/favoritter');
}
