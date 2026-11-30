import { redirect } from 'next/navigation';

// Moved to /familien.
export default function Moved() {
  redirect('/familien');
}
