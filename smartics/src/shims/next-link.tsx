import type { AnchorHTMLAttributes } from 'react';
// next/link for the hash router
export default function Link({ href, ...p }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: any }) {
  return <a href={String(href).startsWith('/') ? '#' + href : href} {...p} />;
}
