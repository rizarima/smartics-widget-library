// how audit actions and record types read in Admin > Audit trail (text lives in lib/i18n-admin.js)
export const ACTIONS = ['partner.approve', 'partner.reject', 'partner.revoke', 'user.create', 'user.role', 'user.password', 'user.delete',
  'content.create', 'content.update', 'content.delete', 'content.import',
  'widget.upload', 'widget.replace', 'widget.update', 'widget.properties', 'widget.hide', 'widget.show', 'widget.delete', 'widget.reset',
  'profile.update', 'profile.avatar', 'profile.avatar_remove', 'profile.password', 'profile.email'];
export const ENTITIES = ['user', 'news', 'packages', 'updates', 'widget', 'profile'];
export const actionLabel = (t, a) => (ACTIONS.includes(a) ? t('a.audit.act.' + a) : a);
export const entityLabel = (t, e) => (ENTITIES.includes(e) ? t('a.audit.ent.' + e) : e);
