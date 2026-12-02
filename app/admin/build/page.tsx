import { requireAdmin } from '@/lib/admin';
import { allWidgets, getContent } from '@/lib/data';
import BuildManager from '@/components/admin/BuildManager';

export const dynamic = 'force-dynamic';

export default async function AdminBuild() {
  const { db } = await requireAdmin('/admin/build');
  if (!db) return null;
  const [widgets, packages, { data: partners }, { data: builds }] = await Promise.all([
    allWidgets(true).then(list => list.map(w => ({ slug: w.slug, name: w.name, categories: w.categories }))),
    getContent('packages'),
    db.from('profiles').select('id, full_name, email, company, status, partner_unique_id').eq('role', 'partner').order('full_name'),
    db.from('widget_builds').select('id, partner_name, partner_unique_id, package_name, widget_count, widget_slugs, status, watermark_id, zip_path, zip_expires_at, built_by_name, built_at').order('built_at', { ascending: false }).limit(100),
  ]);
  return (
    <BuildManager
      widgets={widgets}
      packages={(packages || []).map(p => ({ id: p.id, name: p.name, widget_slugs: p.widget_slugs || [] }))}
      partners={partners || []}
      builds={builds || []}
      hasSecret={!!process.env.WATERMARK_SECRET}
    />
  );
}
