import { notFound } from 'next/navigation';
import { requireAdmin } from '@/lib/admin';
import { allWidgets } from '@/lib/data';
import { TYPES } from '@/lib/content-types';
import ContentAdmin from '@/components/admin/ContentAdmin';
import { getT } from '@/lib/lang';

const NAV = { berita: 'a.nav.news', package: 'a.nav.packages', update: 'a.nav.updates' };

export const dynamic = 'force-dynamic';

export default async function ContentPage({ params, searchParams }) {
  const type = TYPES[params.type];
  if (!type) notFound();
  const { t } = getT();
  const { db } = await requireAdmin(`/admin/konten/${params.type}`);
  const { data } = await db.from(type.table).select('*').order('date', { ascending: false }).order('id', { ascending: false });
  const widgets = params.type === 'package' ? (await allWidgets()).map(w => ({ slug: w.slug, name: w.name, categories: w.categories, template: w.template })) : [];
  return <ContentAdmin type={params.type} label={t(NAV[params.type])} items={data || []} widgets={widgets} openNew={!!searchParams.new} />;
}
