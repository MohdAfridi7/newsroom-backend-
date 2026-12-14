export const PERMISSIONS = [
  'article:create', 'article:edit_own', 'article:edit_any', 'article:review', 'article:publish', 'article:delete',
  'translation:review', 'media:manage', 'category:manage', 'author:manage', 'breaking:manage', 'comment:moderate',
  'ad:manage', 'analytics:view', 'user:manage', 'role:manage', 'seo:manage', 'menu:manage', 'newsletter:manage',
  'settings:manage', 'logs:view', 'page:manage',
];
export const DEFAULT_ROLES = {
  super_admin: ['*'],
  admin: PERMISSIONS.filter((p) => p !== 'role:manage'),
  editor: ['article:create', 'article:edit_own', 'article:edit_any', 'article:review', 'article:publish', 'translation:review',
    'media:manage', 'category:manage', 'breaking:manage', 'comment:moderate', 'analytics:view', 'seo:manage', 'page:manage', 'author:manage'],
  author: ['article:create', 'article:edit_own', 'media:manage'],
  contributor: ['article:create', 'article:edit_own'],
};
