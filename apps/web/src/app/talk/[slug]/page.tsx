import type { Metadata } from 'next';

import { TalkClient } from './talk-client';

export const metadata: Metadata = {
  title: 'Talk to the receptionist',
};

export default async function TalkPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <TalkClient slug={slug} />;
}
