// values from config/app.config.js (public, so never put a password or key there)
const c = (window as any).SWL_CONFIG || {};
/** alias used when there is no private connection file */
export const DEFAULT_ALIAS: string = c.dbAlias || 'SWL_DB';
/** folder with the widget files; /private/ is only served to people signed in to SmartICS */
export const DATA_BASE: string = c.dataBase || '/private/widget-library/data/';
export const WEBSITE: string = c.website || 'https://smartics-widget-library-rizky-8e68.vercel.app';
export const VERSION: string = (window as any).SWL_VERSION || 'dev';
