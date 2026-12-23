import { navigate, replace, refresh, useRoute, pathOf } from '../router';

export class Redirect { constructor(public to: string) {} }
export class NotFound {}
export const redirect = (to: string): never => { throw new Redirect(to); };
export const notFound = (): never => { throw new NotFound(); };
const router = { push: navigate, replace, refresh, back: () => history.back(), prefetch: () => {} };
export const useRouter = () => router;
export const usePathname = () => pathOf(useRoute().route);
