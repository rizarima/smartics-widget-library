// what one browser does, without the drawing: used by load.mjs to be many people at once
import * as Home from '@/app/page';
import * as Widgets from '@/app/widgets/page';
import * as WidgetDetail from '@/app/widgets/[slug]/page';
import * as ContentList from '@/app/[type]/page';
import AdminHome from '@/app/admin/page';
import AdminAnalytics from '@/app/admin/analytics/page';
import AdminWidgets from '@/app/admin/widget/page';
import Header from '@/components/Header';
import * as api from '../src/shims/api';
import * as data from '../src/shims/data';
import * as db from '../src/db';
import * as sx from '../src/sx';
import * as session from '../src/session';
import { seenRev } from '../src/seen';

const thumbs = async (list: any[]) => { await Promise.all(list.map(w => data.bundledThumb(w.slug))); };
(globalThis as any).USER = {
  api, data, db, sx, session, seenRev,
  pages: {
    home: async () => { await Home.default(); await Header(); await thumbs(await data.latestWidgets(8)); },
    list: async (page = 1, q = '') => { await Widgets.default({ searchParams: { page: String(page), q } } as any); await thumbs((await data.listWidgets({ page, q })).items); },
    detail: (slug: string) => WidgetDetail.default({ params: { slug } } as any),
    content: (type: string) => ContentList.default({ params: { type } } as any),
    admin: () => AdminHome(),
    analytics: () => AdminAnalytics({ searchParams: {} } as any),
    adminWidgets: () => AdminWidgets(),
  },
};
