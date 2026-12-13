import { redirect } from 'next/navigation';

export interface VerdictsRedirectPageProps {
  searchParams?: Promise<{ topic?: string }>;
}

export default async function VerdictsRedirectPage(
  props: VerdictsRedirectPageProps,
) {
  const params = props.searchParams ? await props.searchParams : undefined;
  const topic = params?.topic;

  if (topic) {
    redirect(`/verdict?topic=${encodeURIComponent(topic)}`);
  }

  redirect('/verdict');
}
